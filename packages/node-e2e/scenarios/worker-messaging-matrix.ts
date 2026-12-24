import vm from 'node:vm'
import worker_threads, { BroadcastChannel, MessageChannel, Worker } from 'node:worker_threads'
import { ignoreError, longLivedSignal, nextEvent, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = [
  'port-move-to-context',
  'port-post-transferred-stream',
  'port-post-transferred-stream-cancel',
  'port-post-transferred-writable-abort',
]

export const scenarios: Record<string, Scenario> = {}
const w = worker_threads as any
const locks = (globalThis.navigator as any)?.locks
const add = (group: string, runs: Record<string, () => unknown>, extra: Partial<Scenario> = {}) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { ...extra, run }
}
const skip = () => (locks ? undefined : 'Web Locks are not available')

add(
  'locks',
  {
    request: () => locks.request('a', noop),
    'request-unique-name': () => locks.request(`lock-${Math.random()}`, noop),
    'request-signal': () => locks.request('a', { signal: longLivedSignal }, noop),
    'request-shared': () => Promise.all([1, 2].map(() => locks.request('a', { mode: 'shared' }, noop))),
    'request-queued': () => Promise.all([1, 2, 3].map(() => locks.request('a', async () => {}))),
    'request-queued-signal': () => Promise.all([1, 2, 3].map(() => locks.request('a', { signal: longLivedSignal }, async () => {}))),
    'request-if-available': () => locks.request('a', () => locks.request('a', { ifAvailable: true }, (lock: unknown) => lock)),
    'request-steal': async () => {
      let release: any
      const held = ignoreError(() => locks.request('a', () => new Promise((resolve) => (release = resolve))))
      await locks.request('a', { steal: true }, noop)
      release()
      await held
    },
    'request-callback-error': () =>
      ignoreError(() =>
        locks.request('a', { signal: longLivedSignal }, () => {
          throw new Error('stop')
        }),
      ),
    'request-queued-abort': () =>
      locks.request('a', async () => {
        const controller = new AbortController()
        const queued = ignoreError(() => locks.request('a', { signal: controller.signal }, noop))
        controller.abort()
        await queued
      }),
    'request-aborted': () => ignoreError(() => locks.request('a', { signal: AbortSignal.abort() }, noop)),
    query: () => locks.query(),
  },
  { skip },
)

const { port1, port2 } = new MessageChannel()
port1.unref()
port2.unref()
add('port', {
  'receive-message': () => {
    port1.postMessage({ a: 1 })
    return w.receiveMessageOnPort(port2)
  },
  'receive-message-empty': () => w.receiveMessageOnPort(port2),
  'post-uncloneable': () => ignoreError(() => port1.postMessage(noop)),
  'post-transferred-port': () => {
    const channel = new MessageChannel()
    port1.postMessage(channel.port1, [channel.port1])
    const received = w.receiveMessageOnPort(port2)
    received.message.close()
    channel.port2.close()
  },
  'post-transferred-stream': async () => {
    const stream = new ReadableStream({ start: (controller) => controller.close() })
    port1.postMessage(stream, [stream as any])
    for await (const _ of w.receiveMessageOnPort(port2).message);
  },
  'post-transferred-stream-cancel': async () => {
    const stream = new ReadableStream()
    port1.postMessage(stream, [stream as any])
    await w.receiveMessageOnPort(port2).message.cancel()
  },
  'post-transferred-writable-abort': async () => {
    const stream = new WritableStream()
    port1.postMessage(stream, [stream as any])
    await ignoreError(() => w.receiveMessageOnPort(port2).message.abort())
  },
  'post-blob': () => {
    port1.postMessage(new Blob(['a']))
    return w.receiveMessageOnPort(port2).message.text()
  },
  'post-shared-buffer': () => {
    port1.postMessage(new SharedArrayBuffer(1000))
    return w.receiveMessageOnPort(port2)
  },
  'post-array-buffer-transfer': () => {
    const buffer = new ArrayBuffer(1000)
    port1.postMessage(buffer, [buffer])
    return w.receiveMessageOnPort(port2)
  },
  'mark-untransferable': () => {
    const buffer = new ArrayBuffer(8)
    w.markAsUntransferable(buffer)
    return w.isMarkedAsUntransferable(buffer)
  },
  'mark-uncloneable': () => w.markAsUncloneable?.({}),
  'move-to-context': () => {
    const channel = new MessageChannel()
    const moved = w.moveMessagePortToContext(channel.port1, vm.createContext())
    moved.close()
    channel.port2.close()
  },
  'on-off': () => {
    const channel = new MessageChannel()
    const listener = () => {}
    channel.port1.on('message', listener).off('message', listener)
    channel.port1.close()
  },
  'onmessage-close': async () => {
    const channel: any = new globalThis.MessageChannel()
    const message = new Promise((resolve) => (channel.port1.onmessage = resolve))
    channel.port2.postMessage('a')
    await message
    channel.port1.close()
  },
  'broadcast-unref-close': () => {
    const channel: any = new BroadcastChannel('node-e2e')
    channel.unref()
    channel.close()
  },
  'broadcast-unique-names': () => new BroadcastChannel(`node-e2e-${Math.random()}`).close(),
  'broadcast-pending-close': () => {
    const a = new BroadcastChannel('node-e2e-pending')
    const b = new BroadcastChannel('node-e2e-pending')
    a.postMessage(new Uint8Array(1000))
    a.close()
    b.close()
  },
  'environment-data': () => {
    w.setEnvironmentData('node-e2e', { a: 1 })
    w.getEnvironmentData('node-e2e')
    w.setEnvironmentData('node-e2e', undefined)
  },
})

// One worker serves all cycles, like a worker pool.
const code = `
const w = require('node:worker_threads')
process.on('workerMessage', (value, source) => w.postMessageToThread(source, 'pong').catch(() => {}))
w.parentPort.on('message', (message) => {
  if (message.port) { message.port.postMessage('done'); message.port.close(); return }
  if (message.buffer) return w.parentPort.postMessage(message.buffer, [message.buffer])
  if (message.log) { process.stdout.write('a'); return w.parentPort.postMessage('logged') }
  w.parentPort.postMessage(message)
})
w.parentPort.postMessage('ready')`
let worker: Worker
let started: Promise<unknown> | undefined
const setup = async () => {
  started ??= (async () => {
    worker = new Worker(code, { eval: true, stdout: true })
    worker.stdout.resume()
    worker.setMaxListeners(0)
    worker.unref()
    await nextEvent(worker, 'message')
  })()
  await started
}
const reply = async (message: unknown, transfer: any[] = []) => {
  const received = nextEvent(worker, 'message')
  worker.postMessage(message, transfer)
  return received
}
add(
  'pool',
  {
    echo: () => reply({ a: 1 }),
    'echo-buffer': () => {
      const buffer = new ArrayBuffer(10_000)
      return reply({ buffer }, [buffer])
    },
    'reply-port': async () => {
      const channel = new MessageChannel()
      const closed = nextEvent(channel.port1 as any, 'close')
      const message = nextEvent(channel.port1 as any, 'message')
      worker.postMessage({ port: channel.port2 }, [channel.port2])
      await message
      await closed
    },
    stdout: () => reply({ log: true }),
    'post-message-to-thread': async () => {
      const received = nextEvent(process, 'workerMessage')
      await w.postMessageToThread(worker.threadId, 'ping')
      await received
    },
    'post-message-to-missing-thread': () => ignoreError(() => w.postMessageToThread(99_999, 'ping')),
    'heap-statistics': () => (worker as any).getHeapStatistics?.(),
    'cpu-usage': () => (worker as any).cpuUsage?.(),
    'cpu-profile': async () => {
      const handle = await (worker as any).startCpuProfile?.()
      await handle?.stop()
    },
    'heap-profile': async () => {
      const handle = await (worker as any).startHeapProfile?.()
      await handle?.stop()
    },
    'ref-unref': () => {
      worker.ref()
      worker.unref()
    },
    'event-loop-utilization': () => worker.performance.eventLoopUtilization(),
  },
  { setup },
)
