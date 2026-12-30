import assert from 'node:assert/strict'
import { once } from 'node:events'
import { open, writeFile } from 'node:fs/promises'
import threads, { MessageChannel, Worker } from 'node:worker_threads'
import { noop } from '../src/helpers.ts'
import { pooledWorker } from '../src/pooledWorker.ts'
import type { Scenarios } from '../src/types.ts'

const start = (code: string, workerData?: unknown) =>
  new Worker(
    `
  const { parentPort, workerData, locks } = require('node:worker_threads')
  ${code}
`,
    { eval: true, workerData },
  )

const word = () => new Int32Array(new SharedArrayBuffer(4))
const shared = word()

export const scenarios: Scenarios = {
  'thread-message-late-ack': pooledWorker(
    `
    process.on('workerMessage', value => parentPort.postMessage(value))
    parentPort.on('message', flag => {
      parentPort.postMessage('blocked')
      Atomics.wait(flag, 0, 0)
    })
  `,
    async (worker) => {
      const flag = word()
      worker.postMessage(flag)
      await once(worker, 'message')
      const delivered = once(worker, 'message')
      try {
        await assert.rejects(threads.postMessageToThread(worker.threadId, 'late', 5), { code: 'ERR_WORKER_MESSAGING_TIMEOUT' })
      } finally {
        Atomics.store(flag, 0, 1)
        Atomics.notify(flag, 0)
      }
      assert.deepEqual(await delivered, ['late'])
    },
  ),
  'thread-message-handler-throws': pooledWorker(
    `
    process.on('workerMessage', value => {
      if (value === 'fail') throw new Error('message failed')
    })
  `,
    async (worker) => {
      await assert.rejects(threads.postMessageToThread(worker.threadId, 'fail'), { code: 'ERR_WORKER_MESSAGING_ERRORED' })
      await threads.postMessageToThread(worker.threadId, 'ok')
    },
  ),
  'port-transfer-with-backlog': pooledWorker(
    `
    parentPort.on('message', port => {
      let bytes = 0
      port.on('message', data => {
        if (data === null) {
          port.close()
          parentPort.postMessage(bytes)
        } else {
          bytes += data.byteLength
        }
      })
    })
  `,
    async (worker) => {
      const { port1, port2 } = new MessageChannel()
      const closed = once(port1, 'close')
      for (let i = 0; i < 4; i++) port1.postMessage(new Uint8Array(16384))
      port1.postMessage(null)
      worker.postMessage(port2, [port2])
      assert.deepEqual(await once(worker, 'message'), [65536])
      await closed
    },
  ),
  'port-transfer-rollback': {
    async run() {
      const { port1, port2 } = new MessageChannel()
      try {
        assert.throws(() => structuredClone({ port1, fn: noop }, { transfer: [port1] }), { name: 'DataCloneError' })
        port1.postMessage('ping')
        const [message] = await once(port2, 'message')
        port2.postMessage(message)
        assert.deepEqual(await once(port1, 'message'), ['ping'])
      } finally {
        port1.close()
        port2.close()
      }
    },
  },
  'file-handle-worker-return': pooledWorker(
    `
    parentPort.on('message',async file => {
      const text = await file.readFile('utf8')
      parentPort.postMessage({ file, text }, [file])
    })
  `,
    async (worker) => {
      await writeFile('worker-file', 'abc')
      const file = await open('worker-file')
      worker.postMessage(file, [file])
      const [result] = await once(worker, 'message')
      await result.file.close()
      assert.equal(result.text, 'abc')
    },
  ),
  'worker-profile-exit': {
    skip: () => (typeof Worker.prototype.startCpuProfile === 'function' ? undefined : 'worker profiling unavailable'),
    async run() {
      const worker = start(`
        parentPort.once('message', () => {})
        parentPort.postMessage('ready')
      `)
      await once(worker, 'message')
      const profile = await worker.startCpuProfile()
      const exit = once(worker, 'exit')
      worker.postMessage('exit')
      assert.deepEqual(await exit, [0])
      try {
        await profile.stop()
      } catch (error) {
        assert.equal((error as NodeJS.ErrnoException).code, 'ERR_WORKER_NOT_RUNNING')
      }
    },
  },
  'worker-lock-queue-exit': {
    skip: () => (threads.locks ? undefined : 'locks unavailable'),
    async run() {
      const name = 'queued-lock'
      await threads.locks.request(name, async () => {
        const worker = start(
          `
          parentPort.ref()
          locks.request(workerData, () => {})
          // The parent cannot see another thread's queue in its own snapshot.
          locks.query().then(({ pending }) => parentPort.postMessage(pending.some(lock => lock.name === workerData)))
        `,
          name,
        )
        try {
          assert.deepEqual(await once(worker, 'message'), [true])
        } finally {
          await worker.terminate()
        }
      })
      await threads.locks.request(name, noop)
      assert(!(await threads.locks.query()).pending?.some((lock) => lock.name === name))
    },
  },
  'atomic-partial-notify': {
    async run() {
      const pending = Array.from({ length: 4 }, () => Atomics.waitAsync(shared, 0, 0).value)
      assert.equal(Atomics.notify(shared, 0, 1), 1)
      assert.equal(Atomics.notify(shared, 0), 3)
      assert((await Promise.all(pending)).every((result) => result === 'ok'))
      assert.equal(Atomics.notify(shared, 0), 0)
    },
  },
  'atomic-timeout-reuse': {
    async run() {
      // The scenario host keeps the process alive while the async wait expires.
      assert.equal(await Atomics.waitAsync(shared, 0, 0, 1).value, 'timed-out')
      const pending = Atomics.waitAsync(shared, 0, 0).value
      assert.equal(Atomics.notify(shared, 0), 1)
      assert.equal(await pending, 'ok')
    },
  },
  'atomic-worker-exit': {
    async run() {
      const worker = start(
        `
      parentPort.ref()
      parentPort.postMessage(Atomics.waitAsync(workerData, 0, 0).async)
    `,
        shared,
      )
      assert.deepEqual(await once(worker, 'message'), [true])
      await worker.terminate()
      assert.equal(Atomics.notify(shared, 0), 0)
    },
  },
}
