import assert from 'node:assert/strict'
import { longLivedSignal } from '../src/helpers.ts'
import type { Scenarios } from '../src/types.ts'

class Payload {}
const buffer = () => new Uint8Array(64 * 1024)
const byteStream = () =>
  new ReadableStream<Uint8Array>({
    type: 'bytes',
    start(controller) {
      controller.enqueue(buffer())
      controller.close()
    },
  })
let shared: ReadableStream<number>

export const scenarios: Scenarios = {
  'byob-release-pending': {
    async run() {
      let source!: ReadableByteStreamController
      const stream = new ReadableStream({
        type: 'bytes',
        start(controller) {
          source = controller
        },
      })
      const reader = stream.getReader({ mode: 'byob' })
      const pending = reader.read(buffer())
      reader.releaseLock()
      await assert.rejects(pending, TypeError)
      const next = stream.getReader()
      source.close()
      assert((await next.read()).done)
      next.releaseLock()
    },
  },
  'byob-partial-min-cancel': {
    async run() {
      const partial = Promise.withResolvers<void>()
      const stream = new ReadableStream({
        type: 'bytes',
        start(controller) {
          controller.enqueue(new Uint8Array(3))
        },
        pull() {
          partial.resolve()
        },
      })
      const reader = stream.getReader({ mode: 'byob' })
      const read = reader.read(buffer(), { min: 8 })
      await partial.promise
      await reader.cancel()
      assert((await read).done)
      reader.releaseLock()
    },
  },
  'byob-switch-to-default': {
    async run() {
      const stream = byteStream()
      const reader = stream.getReader({ mode: 'byob' })
      assert.equal((await reader.read(new Uint8Array(8))).value?.byteLength, 8)
      reader.releaseLock()
      const next = stream.getReader()
      assert.equal((await next.read()).value?.byteLength, 65536 - 8)
      assert((await next.read()).done)
      next.releaseLock()
    },
  },
  'byob-close-in-pull': {
    async run() {
      const stream = new ReadableStream({
        type: 'bytes',
        pull(controller) {
          const request = controller.byobRequest!
          controller.close()
          request.respond(0)
        },
      })
      const reader = stream.getReader({ mode: 'byob' })
      assert((await reader.read(new Uint8Array(8))).done)
      reader.releaseLock()
    },
  },
  'byte-tee-mixed-readers': {
    async run() {
      const [a, b] = byteStream().tee()
      const fast = a.getReader({ mode: 'byob' })
      const slow = b.getReader()
      await Promise.all([fast.read(new Uint8Array(8)), slow.read()])
      const canceled = slow.cancel()
      while (!(await fast.read(buffer())).done) {}
      await canceled
      fast.releaseLock()
      slow.releaseLock()
    },
  },
  'tee-two-cancel-reasons': {
    async run() {
      let calls = 0
      const reasons = [new Payload(), new Payload()]
      const [a, b] = new ReadableStream({
        cancel(reason) {
          calls++
          assert.equal(reason[0], reasons[0])
          assert.equal(reason[1], reasons[1])
        },
      }).tee()
      await Promise.all([a.cancel(reasons[0]), b.cancel(reasons[1])])
      assert.equal(calls, 1)
    },
  },
  'pipe-abort-during-write': {
    async run() {
      const started = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const sink = new WritableStream({
        write() {
          started.resolve()
          return release.promise
        },
      })
      const source = new ReadableStream({
        start(controller) {
          controller.enqueue(1)
        },
      })
      const controller = new AbortController()
      const pipe = source.pipeTo(sink, { signal: controller.signal })
      await started.promise
      controller.abort()
      release.resolve()
      await assert.rejects(pipe, { name: 'AbortError' })
      assert(!source.locked && !sink.locked)
    },
  },
  'pipe-shared-source-retry': {
    setup() {
      shared = new ReadableStream({
        pull(controller) {
          controller.enqueue(1)
        },
      })
    },
    async run() {
      const sink = new WritableStream({
        write() {
          throw new Error('sink failed')
        },
      })
      await assert.rejects(shared.pipeTo(sink, { preventCancel: true, signal: longLivedSignal }), /sink failed/)
      assert(!shared.locked)
    },
    teardown: () => shared.cancel(),
  },
  'writer-release-before-drain': {
    async run() {
      const release = Promise.withResolvers<void>()
      const sink = new WritableStream({ write: () => release.promise })
      const writer = sink.getWriter()
      const write = writer.write(buffer())
      const ready = writer.ready
      writer.releaseLock()
      await assert.rejects(ready, TypeError)
      release.resolve()
      await write
      const next = sink.getWriter()
      await next.close()
      next.releaseLock()
    },
  },
  'transform-flush-reject': {
    async run() {
      const stream = new TransformStream({
        flush(controller) {
          controller.enqueue(new Payload())
          throw new Error('flush failed')
        },
      })
      const writer = stream.writable.getWriter()
      const reader = stream.readable.getReader()
      const first = reader.read()
      const second = reader.read()
      await Promise.all([assert.rejects(writer.close(), /flush failed/), assert.rejects(second, /flush failed/)])
      assert((await first).value instanceof Payload)
      writer.releaseLock()
      reader.releaseLock()
    },
  },
}
