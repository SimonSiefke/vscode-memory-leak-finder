import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { noop } from '../src/helpers.ts'
import { pooledWorker } from '../src/pooledWorker.ts'
import type { Scenarios } from '../src/types.ts'
import { bytes } from './webassembly-instance.ts'

const wasm = (globalThis as any).WebAssembly
class Payload {}
const headers = { 'content-type': 'application/wasm' }
const response = () => new Response(bytes, { headers })
// (module (import "e" "f" (func)) (import "e" "m" (memory 1 2))
//   (func (export "g") call 0 i32.const 65536 i32.const 42 i32.store8))
const storeAfterCall = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 2, 15, 2, 1, 101, 1, 102, 0, 0, 1, 101, 1, 109, 2, 1, 1, 2, 3, 2, 1, 0, 7, 5, 1, 1, 103,
  0, 1, 10, 15, 1, 13, 0, 16, 0, 65, 128, 128, 4, 65, 42, 58, 0, 0, 11,
])

let table: { set(index: number, value: unknown): void; get(index: number): () => unknown }
let externref: { value: unknown }
let compiledModule: unknown
const compile = () => (compiledModule ??= new wasm.Module(bytes))

export const scenarios: Scenarios = {
  'wasm-stream-source-error': {
    async run() {
      let sent = false
      const stream = new ReadableStream(
        {
          pull(controller) {
            if (sent) controller.error(new Error('source failed'))
            else {
              controller.enqueue(bytes.slice(0, 8))
              sent = true
            }
          },
        },
        { highWaterMark: 0 },
      )
      await assert.rejects(wasm.compileStreaming(new Response(stream, { headers })), /source failed/)
    },
  },
  'wasm-stream-used-body': {
    async run() {
      const body = response()
      await body.arrayBuffer()
      await assert.rejects(wasm.instantiateStreaming(body), { code: 'ERR_WEBASSEMBLY_RESPONSE' })
    },
  },
  'wasm-stream-import-reject': {
    async run() {
      await assert.rejects(wasm.instantiateStreaming(response(), { e: {} }), wasm.LinkError)
      const result = await wasm.instantiateStreaming(response(), { e: { f: noop } })
      result.instance.exports.g()
    },
  },
  'wasm-import-throws': {
    run() {
      const error = Object.assign(new Error('import failed'), { payload: new Payload() })
      const instance = new wasm.Instance(compile(), {
        e: {
          f() {
            throw error
          },
        },
      })
      assert.throws(
        () => instance.exports.g(),
        (caught: unknown) => caught === error,
      )
    },
  },
  'wasm-table-clear-function': {
    setup() {
      table = new wasm.Table({ element: 'anyfunc', initial: 1 })
    },
    run() {
      const payload = new Payload()
      const instance = new wasm.Instance(compile(), { e: { f: () => payload } })
      table.set(0, instance.exports.g)
      try {
        table.get(0)()
      } finally {
        table.set(0, null)
      }
    },
  },
  'wasm-externref-replace': {
    setup() {
      externref = new wasm.Global({ value: 'externref', mutable: true }, null)
    },
    run() {
      for (const value of [new Payload(), new Payload()]) {
        externref.value = value
        assert.equal(externref.value, value)
      }
      externref.value = null
    },
  },
  'wasm-shared-memory-worker': pooledWorker(
    `
      let memory
      parentPort.on('message', value => {
        if (value === 'check') {
          const size = memory.buffer.byteLength
          memory = undefined
          parentPort.postMessage(size)
        } else {
          memory = value
          parentPort.postMessage(memory.buffer.byteLength)
        }
      })
    `,
    async (worker) => {
      const memory = new wasm.Memory({ initial: 1, maximum: 2, shared: true })
      worker.postMessage(memory)
      assert.deepEqual(await once(worker, 'message'), [65536])
      memory.grow(1)
      worker.postMessage('check')
      assert.deepEqual(await once(worker, 'message'), [131072])
    },
  ),
  'wasm-grow-in-import': {
    run() {
      const memory = new wasm.Memory({ initial: 1, maximum: 2 })
      const instance = new wasm.Instance(new wasm.Module(storeAfterCall), { e: { m: memory, f: () => memory.grow(1) } })
      instance.exports.g()
      assert.equal(new Uint8Array(memory.buffer)[65536], 42)
    },
  },
  'wasm-module-worker-clone': pooledWorker(
    `
      parentPort.on('message', module => {
        let calls = 0
        const instance = new WebAssembly.Instance(module, { e: { f() { calls++ } } })
        instance.exports.g()
        parentPort.postMessage(calls)
      })
    `,
    async (worker) => {
      worker.postMessage(compile())
      assert.deepEqual(await once(worker, 'message'), [1])
    },
  ),
  'wasm-stream-worker-exit': {
    async run() {
      const worker = new Worker(
        `
          const { parentPort, workerData } = require('node:worker_threads')
          parentPort.ref()
          let sent = false
          const stream = new ReadableStream({
            pull(controller) {
              if (sent) {
                parentPort.postMessage('pending')
                return new Promise(() => {})
              }
              controller.enqueue(workerData)
              sent = true
            }
          }, { highWaterMark: 0 })
          WebAssembly.compileStreaming(new Response(stream, { headers: { 'content-type': 'application/wasm' } }))
        `,
        { eval: true, workerData: bytes.slice(0, 8) },
      )
      try {
        assert.deepEqual(await once(worker, 'message'), ['pending'])
      } finally {
        await worker.terminate()
      }
    },
  },
}
