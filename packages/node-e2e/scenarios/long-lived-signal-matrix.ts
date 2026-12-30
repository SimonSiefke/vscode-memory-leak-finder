import childProcess from 'node:child_process'
import dgram from 'node:dgram'
import { EventEmitter, on, once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import readline from 'node:readline'
import readlinePromises from 'node:readline/promises'
import { addAbortSignal, finished, PassThrough, pipeline, Readable, Writable } from 'node:stream'
import streamPromises from 'node:stream/promises'
import timers from 'node:timers/promises'
import tls from 'node:tls'
import * as util from 'node:util'
import { MessageChannel, Worker } from 'node:worker_threads'
import { cert, key } from '../src/certificate.ts'
import { ignoreError, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']
export const nodeOnly = [
  'abort-signal-transfer',
  'abort-signal-transfer-short-lived',
  'abort-signal-transfer-to-closed-port',
  'abort-signal-transfer-to-exited-worker',
]

// One signal is passed to every operation and is never aborted, like a signal for the shutdown of a server.
// However an operation ends, it must not stay registered on the signal.
export const scenarios: Record<string, Scenario> = {}

const signal = longLivedSignal
const add = (name: string, run: () => unknown, extra: Partial<Scenario> = {}) => {
  scenarios[name] = { run, ...extra }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
const refused = { host: '127.0.0.1', port: 1, signal }

const withServer = (name: string, create: () => net.Server, run: (port: number) => unknown) => {
  let server: net.Server
  let port = 0
  add(name, () => run(port), {
    async setup() {
      server = create()
      port = await listen(server)
    },
    teardown() {
      if ('closeAllConnections' in server) {
        ;(server as http.Server).closeAllConnections()
      }
      server.close()
    },
  })
}
const withDirectory = (name: string, run: (directory: string) => unknown) => {
  let directory = ''
  add(name, () => run(directory), {
    setup() {
      directory = fs.mkdtempSync(join(tmpdir(), 'node-e2e-signal-'))
      fs.writeFileSync(join(directory, 'file.txt'), 'content')
    },
    teardown() {
      fs.rmSync(directory, { recursive: true, force: true })
    },
  })
}

// sockets
const createEndingServer = () => net.createServer((socket) => socket.on('error', noop).end())
withServer('net-connect-end', createEndingServer, async (port) => {
  await waitForClose(net.connect({ host: '127.0.0.1', port, signal }).resume())
})
withServer('net-connect-destroy', createEndingServer, async (port) => {
  const socket = net.connect({ host: '127.0.0.1', port, signal })
  await nextEvent(socket, 'connect')
  socket.destroy()
  await waitForClose(socket)
})
add('net-connect-refused', async () => {
  await waitForClose(net.connect(refused).on('error', noop))
})
add('net-connect-destroy-right-away', async () => {
  await waitForClose(net.connect(refused).destroy())
})
add('net-socket-destroy', async () => {
  await waitForClose(new net.Socket({ signal }).destroy())
})
add('net-server-close', async () => {
  const server = net.createServer()
  server.listen({ host: '127.0.0.1', port: 0, signal })
  await nextEvent(server, 'listening')
  server.close()
  await waitForClose(server)
})
withServer('net-server-address-in-use', createEndingServer, async (port) => {
  const server = net.createServer()
  server.listen({ host: '127.0.0.1', port, signal })
  await nextEvent(server, 'error')
})
add('tls-connect-refused', async () => {
  await waitForClose(tls.connect(refused as any).on('error', noop))
})
withServer(
  'tls-connect-end',
  () => tls.createServer({ cert, key }, (socket) => socket.on('error', noop).end()),
  async (port) => {
    await waitForClose(tls.connect({ host: '127.0.0.1', port, rejectUnauthorized: false, signal } as any).resume())
  },
)
add('dgram-close', async () => {
  const socket = dgram.createSocket({ type: 'udp4', signal })
  socket.close()
  await waitForClose(socket)
})

// http
const createHttpServer = () => http.createServer((_request, response) => response.end('ok'))
withServer('http-get', createHttpServer, async (port) => {
  const request = http.get({ host: '127.0.0.1', port, signal, agent: false })
  const response = await nextEvent(request, 'response')
  response.resume()
  await waitForClose(request)
})
withServer('http-get-destroy', createHttpServer, async (port) => {
  const request = http.get({ host: '127.0.0.1', port, signal, agent: false }).on('error', noop)
  request.destroy()
  await waitForClose(request)
})
add('http-get-refused', async () => {
  await waitForClose(http.get({ ...refused, agent: false }).on('error', noop))
})
add('https-get-refused', async () => {
  await waitForClose(https.get({ ...refused, agent: false }).on('error', noop))
})
withServer('fetch', createHttpServer, async (port) => {
  const response = await fetch(`http://127.0.0.1:${port}`, { signal })
  await response.text()
})
withServer('fetch-cancel-body', createHttpServer, async (port) => {
  const response = await fetch(`http://127.0.0.1:${port}`, { signal })
  await response.body?.cancel()
})
add('fetch-refused', async () => {
  await ignoreError(() => fetch('http://127.0.0.1:2', { signal }))
})
add('request-clone', () => {
  new Request(new Request('http://localhost', { signal }).clone())
})
for (const [name, run] of [
  [
    'http2-request',
    async (client: http2.ClientHttp2Session) => {
      await waitForClose(client.request({}, { signal }).resume())
    },
  ],
  [
    'http2-request-cancel',
    async (client: http2.ClientHttp2Session) => {
      const stream = client.request({}, { signal }).on('error', noop)
      stream.close(http2.constants.NGHTTP2_CANCEL)
      await waitForClose(stream)
    },
  ],
  [
    'http2-request-invalid-header',
    async (client: http2.ClientHttp2Session) => {
      await ignoreError(() => client.request({ connection: 'close' }, { signal }))
    },
  ],
] as const) {
  let server: http2.Http2Server
  let client: http2.ClientHttp2Session
  add(name, () => run(client), {
    async setup() {
      server = http2.createServer((_request, response) => response.end('ok'))
      client = http2.connect(`http://127.0.0.1:${await listen(server)}`)
      await nextEvent(client, 'connect')
    },
    async teardown() {
      client.destroy()
      server.close()
    },
  })
}
add('http2-request-refused', async () => {
  const client = http2.connect('http://127.0.0.1:1').on('error', noop)
  client.request({}, { signal }).on('error', noop)
  await waitForClose(client)
})

// child processes
const failSpawn = async (child: childProcess.ChildProcess) => {
  child.on('error', noop)
  await waitForClose(child)
}
add('spawn', async () => {
  await waitForClose(childProcess.spawn(process.execPath, ['--version'], { signal, stdio: 'ignore' }))
})
add('spawn-missing-file', () => failSpawn(childProcess.spawn('/does-not-exist', { signal })))
add('spawn-missing-directory', () => failSpawn(childProcess.spawn(process.execPath, { signal, cwd: '/does-not-exist' })))
add('spawn-missing-file-ignore-stdio', () => failSpawn(childProcess.spawn('/does-not-exist', { signal, stdio: 'ignore' })))
add('fork-missing-file', () => failSpawn(childProcess.fork('/does-not-exist', { signal, execPath: '/does-not-exist' })))
add('exec-file-missing-file', () => ignoreError(() => util.promisify(childProcess.execFile)('/does-not-exist', { signal })))
add('exec-failure', () => ignoreError(() => util.promisify(childProcess.exec)('exit 3', { signal })))
add('spawn-invalid-stdio', () => ignoreError(() => childProcess.spawn('ls', { signal, stdio: ['invalid'] as any })))

// files
const readFile = util.promisify(fs.readFile) as (path: string, options: object) => Promise<unknown>
const writeFile = util.promisify(fs.writeFile) as (path: string, data: string, options: object) => Promise<void>
withDirectory('fs-read-file', async (directory) => {
  await fs.promises.readFile(join(directory, 'file.txt'), { signal })
  await readFile(join(directory, 'file.txt'), { signal })
})
withDirectory('fs-read-file-missing', async (directory) => {
  await ignoreError(() => fs.promises.readFile(join(directory, 'missing'), { signal }))
  await ignoreError(() => readFile(join(directory, 'missing'), { signal }))
})
withDirectory('fs-write-file', async (directory) => {
  await fs.promises.writeFile(join(directory, 'a'), 'a', { signal })
  await writeFile(join(directory, 'a'), 'a', { signal })
})
withDirectory('fs-write-file-error', async (directory) => {
  await ignoreError(() => fs.promises.writeFile(join(directory, 'missing', 'a'), 'a', { signal }))
  await ignoreError(() => writeFile(join(directory, 'missing', 'a'), 'a', { signal }))
})
withDirectory('fs-read-stream', async (directory) => {
  await waitForClose(fs.createReadStream(join(directory, 'file.txt'), { signal }).resume())
})
withDirectory('fs-read-stream-missing', async (directory) => {
  await waitForClose(fs.createReadStream(join(directory, 'missing'), { signal }).on('error', noop))
})
withDirectory('fs-write-stream', async (directory) => {
  const stream = fs.createWriteStream(join(directory, 'b'), { signal })
  stream.end('b')
  await waitForClose(stream)
})
withDirectory('fs-watch-close', async (directory) => {
  const watcher = fs.watch(directory, { signal })
  watcher.close()
  await waitForClose(watcher)
})
withDirectory('fs-watch-recursive-close', async (directory) => {
  // 'close' is emitted before close() returns.
  fs.watch(directory, { recursive: true, signal }).close()
  await tick()
})
add('fs-watch-missing', () => ignoreError(() => fs.watch('/does-not-exist', { signal })))
withDirectory('fs-promises-watch-return', async (directory) => {
  const iterator = fs.promises.watch(directory, { signal })[Symbol.asyncIterator]()
  const change = iterator.next()
  await tick()
  fs.writeFileSync(join(directory, 'file.txt'), 'changed')
  await change
  await iterator.return?.()
})

// streams
const pendingReadable = () => new ReadableStream({ pull: () => new Promise(noop) })
const pendingWritable = () => new WritableStream({ write: () => new Promise(noop) })
add('stream-finished', async () => {
  const stream = new PassThrough().resume()
  stream.end()
  await streamPromises.finished(stream, { signal })
})
add('stream-finished-error', async () => {
  const stream = new PassThrough().on('error', noop)
  const promise = ignoreError(() => streamPromises.finished(stream, { signal }))
  stream.destroy(new Error('expected'))
  await promise
})
add('stream-finished-cleanup', () => {
  finished(new PassThrough(), { signal }, noop)()
})
add('web-stream-finished-cleanup', () => {
  finished(pendingReadable() as any, { signal }, noop)()
  finished(pendingWritable() as any, { signal }, noop)()
})
{
  // Not a signal, but the same cleanup: the stream is long-lived.
  const readable = pendingReadable()
  const writable = pendingWritable()
  add('web-stream-finished-cleanup-long-lived-stream', () => {
    finished(readable as any, () => {})()
    finished(writable as any, () => {})()
  })
  add('web-stream-finished-abort-long-lived-stream', async () => {
    const controller = new AbortController()
    const promise = ignoreError(() => streamPromises.finished(readable as any, { signal: controller.signal }))
    controller.abort()
    await promise
  })
}
add('stream-pipeline', async () => {
  const sink = new Writable({ write: (_chunk, _encoding, done) => done() })
  await streamPromises.pipeline(Readable.from(['a']), new PassThrough(), sink, { signal })
})
add('stream-pipeline-error', async () => {
  const source = new Readable({
    read() {
      this.destroy(new Error('expected'))
    },
  })
  await ignoreError(() => streamPromises.pipeline(source, new PassThrough(), { signal }))
})
add('stream-pipeline-function-throws', async () => {
  const fail = () => {
    throw new Error('expected')
  }
  await ignoreError(() => pipeline(new PassThrough() as any, fail as any, { signal } as any, noop))
})
add('stream-option-destroy', async () => {
  await waitForClose(new PassThrough({ signal }).destroy())
})
add('stream-option-end', async () => {
  const stream = new PassThrough({ signal }).resume()
  stream.end()
  await waitForClose(stream)
})
add('stream-add-abort-signal', async () => {
  await waitForClose(addAbortSignal(signal, new PassThrough()).destroy())
})
const operators: Record<string, (stream: any) => unknown> = {
  drop: (stream) => stream.drop(1, { signal }).toArray(),
  every: (stream) => stream.every(() => true, { signal }),
  filter: (stream) => stream.filter(() => true, { signal }).toArray(),
  find: (stream) => stream.find(() => true, { signal }),
  flatMap: (stream) => stream.flatMap((value: any) => [value], { signal }).toArray(),
  forEach: (stream) => stream.forEach(() => {}, { signal }),
  'forEach-throws': (stream) => stream.forEach(() => Promise.reject(new Error('expected')), { signal }),
  map: (stream) => stream.map((value: any) => value, { signal }).toArray({ signal }),
  reduce: (stream) => stream.reduce((a: number, b: number) => a + b, 0, { signal }),
  'reduce-throws': (stream) => stream.reduce(() => Promise.reject(new Error('expected')), 0, { signal }),
  some: (stream) => stream.some(() => false, { signal }),
  take: (stream) => stream.take(1, { signal }).toArray(),
}
for (const [name, run] of Object.entries(operators)) {
  add(`stream-operator-${name}`, () => ignoreError(() => run(Readable.from([1, 2, 3]))))
}
add('web-stream-pipe-to', async () => {
  const source = new ReadableStream({ start: (controller) => controller.close() })
  await source.pipeTo(new WritableStream(), { signal })
})
add('web-stream-pipe-to-error', async () => {
  const source = new ReadableStream({ start: (controller) => controller.error(new Error('expected')) })
  await ignoreError(() => source.pipeTo(new WritableStream(), { signal }))
})
add('web-stream-pipe-to-locked', async () => {
  const sink = new WritableStream()
  sink.getWriter()
  await ignoreError(() => pendingReadable().pipeTo(sink, { signal }))
})
add('web-stream-from-web', async () => {
  const source = new ReadableStream({ start: (controller) => controller.close() })
  await waitForClose(Readable.fromWeb(source as any, { signal }).resume())
})

// events
add('events-once', async () => {
  const emitter = new EventEmitter()
  const promise = once(emitter, 'event', { signal })
  emitter.emit('event')
  await promise
})
add('events-once-error', async () => {
  const emitter = new EventEmitter()
  const promise = ignoreError(() => once(emitter, 'event', { signal }))
  emitter.emit('error', new Error('expected'))
  await promise
})
add('events-on-return', async () => {
  await on(new EventEmitter(), 'event', { signal }).return?.()
})
add('events-on-error', async () => {
  const emitter = new EventEmitter()
  const iterator = on(emitter, 'event', { signal })
  emitter.emit('error', new Error('expected'))
  await ignoreError(() => iterator.next())
})
add('event-target-remove-listener', () => {
  const target = new EventTarget()
  const listener = () => {}
  target.addEventListener('event', listener, { signal })
  target.removeEventListener('event', listener)
})
add('event-target-once', () => {
  const target = new EventTarget()
  target.addEventListener('event', () => {}, { once: true, signal })
  target.dispatchEvent(new Event('event'))
})
{
  const target = new EventTarget()
  add('event-target-duplicate-listener', () => {
    target.addEventListener('event', noop, { signal })
  })
}

// timers
add('timers-promises', async () => {
  await timers.setTimeout(1, undefined, { signal })
  await timers.setImmediate(undefined, { signal })
  await timers.scheduler.wait(1, { signal })
})
add('timers-interval-break', async () => {
  for await (const _ of timers.setInterval(1, undefined, { signal })) {
    break
  }
})
add('timers-invalid-ref', async () => {
  await ignoreError(() => timers.setTimeout(1, undefined, { ref: 'invalid' as any, signal }))
  await ignoreError(() => timers.setImmediate(undefined, { ref: 'invalid' as any, signal }))
})

// readline
const createStreams = () => ({ input: new PassThrough(), output: new PassThrough() })
add('readline-close', () => {
  readline.createInterface({ ...createStreams(), signal }).close()
})
add('readline-question-answered', () => {
  const rl = readline.createInterface(createStreams())
  rl.question('question', { signal }, () => {})
  rl.write('answer\n')
  rl.close()
})
add('readline-question-closed', () => {
  const rl = readline.createInterface(createStreams())
  rl.question('question', { signal }, () => {})
  rl.close()
})
add('readline-question-after-close', async () => {
  const rl = readline.createInterface(createStreams())
  rl.close()
  await ignoreError(() => rl.question('question', { signal }, () => {}))
})
add('readline-promises-question-after-close', async () => {
  const rl = readlinePromises.createInterface(createStreams())
  rl.close()
  await ignoreError(() => rl.question('question', { signal }))
})

// other signals
add('util-aborted', () => {
  util.aborted(signal, {})
})
add('abort-signal-any', () => {
  AbortSignal.any([signal, new AbortController().signal])
  AbortSignal.any([AbortSignal.any([signal]), signal])
})
// Not available in Bun.
const transferable = util.transferableAbortSignal?.(new AbortController().signal)
add('abort-signal-transfer', () => {
  structuredClone(transferable, { transfer: [transferable as any] })
})
add('abort-signal-transfer-to-closed-port', () => {
  const { port1 } = new MessageChannel()
  port1.postMessage(transferable, [transferable as any])
  port1.close()
})
add('abort-signal-transfer-short-lived', () => {
  const { signal } = util.transferableAbortController()
  structuredClone(signal, { transfer: [signal as any] })
})
add('abort-signal-transfer-to-exited-worker', async () => {
  const worker = new Worker('', { eval: true, transferList: [transferable as any], workerData: transferable })
  await nextEvent(worker, 'exit')
})
