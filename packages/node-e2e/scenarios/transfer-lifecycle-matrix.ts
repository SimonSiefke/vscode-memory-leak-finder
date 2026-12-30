import assert from 'node:assert/strict'
import { once } from 'node:events'
import { open } from 'node:fs/promises'
import { MessageChannel, type Transferable } from 'node:worker_threads'
import { pooledWorker } from '../src/pooledWorker.ts'
import type { Scenario } from '../src/types.ts'

type Move = <T extends Transferable>(value: T) => Promise<T>
const transfer = <T extends Transferable>(value: T) => structuredClone(value, { transfer: [value] })

const resources: Record<string, (move: Move) => Promise<void>> = {
  async buffer(move) {
    const buffer = new ArrayBuffer(65536)
    new Uint8Array(buffer)[123] = 42
    const result = await move(buffer)
    assert.equal(buffer.byteLength, 0)
    assert.equal(new Uint8Array(result)[123], 42)
  },
  async port(move) {
    const { port1, port2 } = new MessageChannel()
    const result = await move(port1)
    const closed = once(port2, 'close')
    port2.postMessage('delivered')
    assert.deepEqual(await once(result, 'message'), ['delivered'])
    result.close()
    await closed
  },
  async file(move) {
    const handle = await open('transferred', 'w+')
    await handle.writeFile('file')
    const result = await move(handle)
    try {
      const { buffer } = await result.read(Buffer.alloc(4), 0, 4, 0)
      assert.equal(buffer.toString(), 'file')
    } finally {
      await result.close()
    }
  },
  async readable(move) {
    const canceled = Promise.withResolvers<unknown>()
    const source = new ReadableStream({
      start(controller) {
        controller.enqueue(42)
      },
      cancel(reason) {
        canceled.resolve(reason)
      },
    })
    const result = await move(source)
    const reader = result.getReader()
    assert.equal((await reader.read()).value, 42)
    await reader.cancel('complete')
    reader.releaseLock()
    assert.equal(await canceled.promise, 'complete')
  },
  async writable(move) {
    const closed = Promise.withResolvers<void>()
    let total = 0
    const sink = new WritableStream<number>({
      write(n) {
        total += n
      },
      close() {
        closed.resolve()
      },
    })
    const result = await move(sink)
    const writer = result.getWriter()
    await writer.write(42)
    await writer.close()
    writer.releaseLock()
    await closed.promise
    assert.equal(total, 42)
  },
}

const queued: Move = async (value) => {
  const { port1, port2 } = new MessageChannel()
  port1.postMessage(value, [value])
  const receiver = transfer(port2)
  try {
    const [result] = await once(receiver, 'message')
    return result
  } finally {
    receiver.close()
    port1.close()
  }
}

export const scenarios: Record<string, Scenario> = {}
for (const [kind, use] of Object.entries(resources)) {
  scenarios[kind + '-twice'] = { run: () => use(async (value) => transfer(transfer(value))) }
  scenarios[kind + '-queued'] = { run: () => use(queued) }
  scenarios[kind + '-duplicate'] = {
    run: () =>
      use(async (value) => {
        assert.throws(() => structuredClone(value, { transfer: [value, value] }), { name: 'DataCloneError' })
        return transfer(value)
      }),
  }
  scenarios[kind + '-round-trip'] = pooledWorker(`parentPort.on('message', value => parentPort.postMessage(value, [value]))`, (worker) =>
    use(async (value) => {
      worker.postMessage(value, [value])
      const [returned] = await once(worker, 'message')
      return returned
    }),
  )
}
