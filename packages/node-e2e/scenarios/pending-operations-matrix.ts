import childProcess from 'node:child_process'
import dgram from 'node:dgram'
import dns from 'node:dns'
import { once } from 'node:events'
import { open } from 'node:fs/promises'
import fs from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import readline from 'node:readline'
import { Duplex, PassThrough, Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import timers from 'node:timers/promises'
import tls from 'node:tls'
import vm from 'node:vm'
import workerThreads, { MessageChannel, moveMessagePortToContext, Worker } from 'node:worker_threads'
import { cert, key } from '../src/certificate.ts'
import { ignoreError, listen, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['lock-worker-terminated', 'message-port-moved-to-context']

// Something is stuck: a server does not respond, a lookup does not finish, or a lock is not released.
// Work that waits for it is canceled, and must not be kept until the stuck operation ends.
export const scenarios: Record<string, Scenario> = {}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
const add = (name: string, run: () => unknown, extra: Partial<Scenario> = {}) => {
  scenarios[name] = { run, ...extra }
}
const neverLookup = noop as any

// The runner reports every uncaught error. Some scenarios cause one on purpose.
const ignoreUncaught = (event: 'uncaughtException' | 'unhandledRejection'): Partial<Scenario> => {
  let listeners: any[] = []
  return {
    setup() {
      listeners = process.listeners(event as any)
      process.removeAllListeners(event)
      process.on(event as any, noop)
    },
    teardown() {
      process.off(event, noop)
      for (const listener of listeners) {
        process.on(event as any, listener)
      }
    },
  }
}
const neverConnect = { host: 'example.invalid', port: 80, lookup: neverLookup }

// http agent with one busy socket
interface Busy {
  readonly agent: http.Agent
  readonly first: http.ClientRequest
  readonly server: http.Server
  readonly options: http.RequestOptions
}
const withBusyAgent = (name: string, agentOptions: http.AgentOptions, run: (busy: Busy) => unknown) => {
  let busy: Busy
  add(name, () => run(busy), {
    async setup() {
      const server = http.createServer(noop)
      const agent = new http.Agent(agentOptions)
      const options = { host: '127.0.0.1', port: await listen(server), agent }
      const first = http.get(options).on('error', noop)
      await nextEvent(first, 'socket')
      busy = { agent, first, server, options }
    },
    async teardown() {
      busy.first.destroy()
      busy.agent.destroy()
      busy.server.closeAllConnections()
      busy.server.close()
    },
  })
}
const settle = async () => {
  await tick()
  await tick()
}
for (const [name, agentOptions] of [
  ['max-sockets', { maxSockets: 1 }],
  ['keep-alive', { maxSockets: 1, keepAlive: true }],
  ['max-total-sockets', { maxTotalSockets: 1 }],
] as const) {
  withBusyAgent(`http-agent-${name}-destroy`, agentOptions, async ({ options }) => {
    const request = http.get(options).on('error', noop)
    await tick()
    request.destroy()
    await settle()
  })
  withBusyAgent(`http-agent-${name}-abort`, agentOptions, async ({ options }) => {
    const controller = new AbortController()
    http.get({ ...options, signal: controller.signal }).on('error', noop)
    await tick()
    controller.abort()
    await settle()
  })
}
withBusyAgent('http-agent-post-destroy', { maxSockets: 1 }, async ({ options }) => {
  const request = http.request({ ...options, method: 'POST' }).on('error', noop)
  request.write('a', noop)
  await tick()
  request.destroy()
  await settle()
})

add('http-request-lookup', async () => {
  const request = http.get({ ...neverConnect, agent: false }).on('error', noop)
  await tick()
  request.destroy()
  await waitForClose(request)
})

// The socket of a queued request can not be created.
add('http-agent-create-connection-error', async () => {
  class FailingAgent extends http.Agent {
    override createConnection(_options: any, callback: any): any {
      process.nextTick(callback, new Error('no connection'))
    }
  }
  const request = http.get({ host: 'example.invalid', agent: new FailingAgent() }).on('error', noop)
  await waitForClose(request)
})

// https through a proxy that does not respond to CONNECT
const withProxy = (
  name: string,
  onConnect: (socket: Duplex) => void,
  run: (agent: https.Agent, connected: Promise<unknown>) => unknown,
) => {
  let proxy: http.Server
  let agent: https.Agent
  add(name, () => run(agent, nextEvent(proxy, 'tunnel')), {
    async setup() {
      proxy = http.createServer().on('connect', (_request, socket) => {
        socket.on('error', noop).on('end', () => socket.end())
        socket.resume()
        onConnect(socket)
        proxy.emit('tunnel')
      })
      const port = await listen(proxy)
      agent = new https.Agent({ keepAlive: true, proxyEnv: { HTTPS_PROXY: `http://127.0.0.1:${port}` } } as https.AgentOptions)
    },
    teardown() {
      agent.destroy()
      proxy.closeAllConnections()
      proxy.close()
    },
    skip: () => (http.Agent.length === 1 && 'setGlobalProxyFromEnv' in http ? undefined : 'proxyEnv is not supported'),
  })
}
withProxy('https-proxy-tunnel-destroy', noop, async (agent, connected) => {
  const request = https.get({ host: 'example.invalid', agent }).on('error', noop)
  await connected
  request.destroy()
  await settle()
})
withProxy('https-proxy-tunnel-abort', noop, async (agent, connected) => {
  const controller = new AbortController()
  https.get({ host: 'example.invalid', agent, signal: controller.signal }).on('error', noop)
  await connected
  controller.abort()
  await settle()
})
withProxy(
  'https-proxy-tunnel-refused',
  (socket) => socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'),
  async (agent) => {
    await waitForClose(https.get({ host: 'example.invalid', agent }).on('error', noop))
  },
)
withProxy(
  'https-proxy-tunnel-closed',
  (socket) => socket.destroy(),
  async (agent) => {
    await waitForClose(https.get({ host: 'example.invalid', agent }).on('error', noop))
  },
)

// http2
add('http2-lookup-destroy', async () => {
  const session = http2.connect('http://example.invalid', { lookup: neverLookup } as any).on('error', noop)
  await tick()
  session.destroy()
  await settle()
})
add('http2-lookup-close', async () => {
  const session = http2.connect('http://example.invalid', { lookup: neverLookup } as any).on('error', noop)
  await tick()
  session.close()
  await settle()
})
add('http2-lookup-request-destroy', async () => {
  const session = http2.connect('http://example.invalid', { lookup: neverLookup } as any).on('error', noop)
  session.request({}).on('error', noop)
  await tick()
  session.destroy()
  await settle()
})
let busySession: { server: http2.Http2Server; client: http2.ClientHttp2Session }
const withBusySession = (name: string, run: (client: http2.ClientHttp2Session) => unknown) =>
  add(name, () => run(busySession.client), {
    async setup() {
      const server = http2
        .createServer({ settings: { maxConcurrentStreams: 1 } })
        .on('stream', noop)
        .on('sessionError', noop)
      const client = http2.connect(`http://127.0.0.1:${await listen(server)}`).on('error', noop)
      await nextEvent(client, 'remoteSettings')
      client.request({}).on('error', noop)
      await nextEvent(server, 'stream')
      busySession = { server, client }
    },
    async teardown() {
      busySession.client.destroy()
      await waitForClose(busySession.client)
      busySession.server.close()
    },
  })
withBusySession('http2-max-streams-destroy', async (client) => {
  const stream = client.request({}).on('error', noop)
  await tick()
  stream.destroy()
  await waitForClose(stream)
})
withBusySession('http2-max-streams-close', async (client) => {
  const stream = client.request({}).on('error', noop)
  await tick()
  stream.close(http2.constants.NGHTTP2_CANCEL)
  await timers.setTimeout(5)
})
withBusySession('http2-max-streams-abort', async (client) => {
  const controller = new AbortController()
  const stream = client.request({}, { signal: controller.signal }).on('error', noop)
  await tick()
  controller.abort()
  await waitForClose(stream)
})

// http2 files
const withFileServer = (name: string, statCheck: () => boolean, path = import.meta.filename) => {
  let server: http2.Http2Server
  let client: http2.ClientHttp2Session
  const uncaught = ignoreUncaught('uncaughtException')
  add(
    name,
    async () => {
      const responded = nextEvent(server, 'responded')
      const stream = client.request({}).on('error', noop).resume()
      await responded
      stream.destroy()
      await waitForClose(stream)
    },
    {
      async setup() {
        uncaught.setup?.()
        server = http2.createServer().on('stream', (stream: http2.ServerHttp2Stream) => {
          stream.on('error', noop).on('close', () => server.emit('responded'))
          const destroyLater = () => setImmediate(() => stream.destroy())
          stream.respondWithFile(
            path,
            {},
            {
              onError: destroyLater,
              statCheck: () => {
                destroyLater()
                return statCheck()
              },
            },
          )
        })
        client = http2.connect(`http://127.0.0.1:${await listen(server)}`).on('error', noop)
      },
      async teardown() {
        uncaught.teardown?.()
        client.destroy()
        await waitForClose(client)
        server.close()
      },
    },
  )
}
withFileServer('http2-file-stat-check-throws', () => {
  throw new Error('expected')
})
withFileServer('http2-file-stat-check-canceled', () => false)
withFileServer('http2-file-missing', () => false, '/does/not/exist')
withFileServer('http2-file-directory', () => false, '/')

// Sockets
add('net-lookup-destroy', async () => {
  const socket = net.connect(neverConnect).on('error', noop)
  await tick()
  socket.destroy()
  await waitForClose(socket)
})
add('tls-lookup-destroy', async () => {
  const socket = tls.connect(neverConnect).on('error', noop)
  await tick()
  socket.destroy()
  await waitForClose(socket)
})
add('tls-over-pending-socket-destroy', async () => {
  const raw = net.connect(neverConnect).on('error', noop)
  const socket = tls.connect({ socket: raw }).on('error', noop)
  await tick()
  raw.destroy()
  await waitForClose(socket)
})
add('tls-over-duplex-destroy', async () => {
  const socket = tls.connect({ socket: new Duplex({ read: noop, write: noop }) as net.Socket }).on('error', noop)
  await tick()
  socket.destroy()
  await waitForClose(socket)
})
add('tls-server-over-duplex-ended', async () => {
  const raw = new Duplex({ read: noop, write: (_chunk, _encoding, done) => done() })
  const socket = new tls.TLSSocket(raw as net.Socket, { isServer: true, key, cert }).on('error', noop)
  raw.push(null)
  await tick()
  socket.destroy()
  await waitForClose(socket)
})
const closeSocket = async (socket: dgram.Socket) => {
  await tick()
  socket.close()
  await waitForClose(socket)
}
add('dgram-bind-lookup-close', async () => {
  const socket = dgram.createSocket({ type: 'udp4', lookup: neverLookup })
  socket.bind(0, 'example.invalid')
  await closeSocket(socket)
})
add('dgram-send-lookup-close', async () => {
  const socket = dgram.createSocket({
    type: 'udp4',
    lookup: (host, options, done) => (host === '0.0.0.0' ? dns.lookup(host, options, done) : undefined),
  })
  socket.send('a', 9, 'example.invalid', noop)
  await nextEvent(socket, 'listening')
  await closeSocket(socket)
})
add('dgram-connect-lookup-close', async () => {
  const socket = dgram.createSocket({
    type: 'udp4',
    lookup: (host, options, done) => (host === '0.0.0.0' ? dns.lookup(host, options, done) : undefined),
  })
  socket.connect(9, 'example.invalid')
  await nextEvent(socket, 'listening')
  await closeSocket(socket)
})

// dns
let silentServer: dgram.Socket
add(
  'dns-resolver-cancel',
  async () => {
    const resolver = new dns.promises.Resolver()
    resolver.setServers([`127.0.0.1:${silentServer.address().port}`])
    const result = ignoreError(() => resolver.resolve4('example.org'))
    await tick()
    resolver.cancel()
    await result
  },
  {
    async setup() {
      silentServer = dgram.createSocket('udp4').bind(0, '127.0.0.1')
      await nextEvent(silentServer, 'listening')
    },
    teardown() {
      silentServer.close()
    },
  },
)

// Files
// Files that are still open are kept here, because garbage collection of an open file is an error.
const openFiles = new Set<any>()
const failToRead = async (options?: any) => {
  const file = await open(import.meta.filename)
  openFiles.add(file)
  file.read = (async () => {
    throw new Error('expected')
  }) as any
  const reader = (file.readableWebStream as any)(options).getReader()
  await ignoreError(() => reader.read())
  await tick()
  return file
}
const forgetClosedFiles = async () => {
  await timers.setTimeout(5)
  for (const file of openFiles) {
    if (file.fd === -1) {
      openFiles.delete(file)
    }
  }
}
add(
  'file-handle-web-stream-read-error',
  async () => {
    void (await failToRead()).close()
    await forgetClosedFiles()
  },
  ignoreUncaught('unhandledRejection'),
)
add(
  'file-handle-web-stream-read-error-auto-close',
  async () => {
    await failToRead({ autoClose: true })
    await forgetClosedFiles()
  },
  ignoreUncaught('unhandledRejection'),
)
add('file-handle-web-stream-cancel', async () => {
  const file = await open(import.meta.filename)
  const reader = file.readableWebStream().getReader()
  await reader.read()
  await reader.cancel()
  await file.close()
})
add('file-handle-stream-close', async () => {
  const file = await open(import.meta.filename)
  const stream = file.createReadStream().on('error', noop)
  stream.read()
  void ignoreError(() => file.close())
  await waitForClose(stream)
})
add('read-stream-destroy-while-opening', async () => {
  const stream = fs.createReadStream(import.meta.filename).on('error', noop)
  await undefined
  stream.destroy()
  await waitForClose(stream)
})
add('write-stream-destroy-while-writing', async () => {
  const stream = fs.createWriteStream('pending-write').on('error', noop)
  await once(stream, 'open')
  stream.write(Buffer.alloc(100_000), noop)
  stream.write(Buffer.alloc(100_000), noop)
  stream.destroy()
  await waitForClose(stream)
})

// Streams
const stuckSink = new Writable({ highWaterMark: 1, write: noop }).setMaxListeners(0)
add('pipe-to-stuck-sink', async () => {
  const source = new Readable({ read: noop })
  source.push('a')
  source.pipe(stuckSink)
  await tick()
  source.unpipe(stuckSink)
  source.destroy()
})
add('pipeline-to-stuck-sink-abort', async () => {
  const source = new Readable({ read: noop })
  source.push('a')
  const controller = new AbortController()
  const result = ignoreError(() => pipeline(source, new Writable({ write: noop }), { signal: controller.signal }))
  await tick()
  controller.abort()
  await result
})
add('stream-map-pending-abort', async () => {
  const controller = new AbortController()
  const source = Readable.from([1, 2])
  // The result stays pending, because the callbacks never finish.
  void ignoreError(() => source.map(() => new Promise(noop), { signal: controller.signal, concurrency: 2 }).toArray())
  await tick()
  controller.abort()
  await tick()
})
add('stream-iterator-pending-destroy', async () => {
  const source = new Readable({ read: noop })
  const next = source[Symbol.asyncIterator]().next().catch(noop)
  await tick()
  source.destroy()
  await next
})
add('readline-question-pending-close', async () => {
  const lines = readline.promises.createInterface({ input: new PassThrough(), output: new PassThrough() })
  void lines.question('?').catch(noop)
  await tick()
  lines.close()
})

// stream/iter
let shared: any
add(
  'share-pending-abort',
  async () => {
    const controller = new AbortController()
    const iterator = shared.pull((chunks: unknown) => chunks, { signal: controller.signal })[Symbol.asyncIterator]()
    const next = iterator.next().catch(noop)
    await tick()
    controller.abort()
    await next
  },
  {
    skip: () => (process.execArgv.includes('--experimental-stream-iter') ? undefined : '--experimental-stream-iter is needed'),
    async setup() {
      const name = 'node:stream/iter'
      const { share } = await import(name)
      shared = share({ [Symbol.asyncIterator]: () => ({ next: () => new Promise(noop) }) })
    },
    teardown() {
      shared.cancel()
    },
  },
)

// Locks
const locks = (workerThreads.locks ?? (navigator as any).locks) as any
const withLock = (name: string, run: () => unknown) => {
  let release: () => void
  add(name, run, {
    skip: () => (locks ? undefined : 'locks are not supported'),
    async setup() {
      await new Promise<void>((granted) => {
        void locks.request('busy', () => {
          granted()
          return new Promise<void>((resolve) => {
            release = resolve
          })
        })
      })
    },
    teardown: () => release(),
  })
}
withLock('lock-abort', async () => {
  const controller = new AbortController()
  const request = locks.request('busy', { signal: controller.signal }, noop).catch(noop)
  await tick()
  controller.abort()
  await request
})
withLock('lock-if-available', () => locks.request('busy', { ifAvailable: true }, () => {}))
add('lock-worker-terminated', async () => {
  const worker = new Worker(
    `const { parentPort } = require('node:worker_threads')
    const port = parentPort
    navigator.locks.request('worker', () => { port.postMessage('held'); return new Promise(() => {}) })
    navigator.locks.request('worker', () => {})
    port.ref()`,
    { eval: true },
  )
  await nextEvent(worker, 'message')
  await worker.terminate()
})

// Workers and processes
const idle = 'setInterval(() => {}, 1000)'
add('worker-terminate-before-online', async () => {
  const worker = new Worker(idle, { eval: true })
  worker.postMessage('a')
  await worker.terminate()
})
add('worker-terminate-with-port', async () => {
  const { port1, port2 } = new MessageChannel()
  const worker = new Worker(idle, { eval: true, workerData: port2, transferList: [port2] })
  port1.on('message', noop)
  const closed = waitForClose(port1)
  await worker.terminate()
  await closed
})
add('worker-terminate-with-stdin', async () => {
  const worker = new Worker(`process.stdin.resume();${idle}`, { eval: true, stdin: true, stdout: true })
  worker.stdin?.write('a')
  await nextEvent(worker, 'online')
  await worker.terminate()
})
add('spawn-abort-while-writing', async () => {
  const controller = new AbortController()
  const child = childProcess.spawn(process.execPath, ['-e', idle], { signal: controller.signal }).on('error', noop)
  child.stdin.on('error', noop)
  child.stdin.write('a'.repeat(100_000))
  controller.abort()
  await waitForClose(child)
})
add('exec-max-buffer', async () => {
  await new Promise<void>((resolve) => {
    childProcess.execFile(process.execPath, ['-p', '"a".repeat(1000)'], { maxBuffer: 10 }, () => resolve())
  })
})

// fetch to a host that is used only once
let everyAddress: http.Server
let address = 0
const nextUrl = () => {
  address++
  return `http://127.0.${1 + (address >> 8)}.${address & 255}:${(everyAddress.address() as net.AddressInfo).port}`
}
const allAddresses: Partial<Scenario> = {
  skip: () => (process.platform === 'linux' ? undefined : 'needs the 127.0.0.0/8 network'),
  async setup() {
    everyAddress = http.createServer((request, response) => {
      if (request.url === '/') {
        response.end('a')
      }
    })
    everyAddress.keepAliveTimeout = 1
    await new Promise<void>((resolve) => everyAddress.listen(0, '0.0.0.0', () => resolve()))
  },
  teardown() {
    everyAddress.closeAllConnections()
    everyAddress.close()
  },
}
add('fetch-new-host', async () => void (await (await fetch(nextUrl())).text()), allAddresses)
add(
  'fetch-new-host-abort',
  async () => {
    const controller = new AbortController()
    const request = nextEvent(everyAddress, 'request')
    const response = fetch(`${nextUrl()}/stuck`, { signal: controller.signal }).catch(noop)
    await request
    controller.abort()
    await response
  },
  allAddresses,
)

// Message ports
add('message-port-unread-peer-closed', async () => {
  const { port1 } = new MessageChannel()
  port1.postMessage('unread')
  port1.close()
  await tick()
})
add('message-port-unread-closed', async () => {
  const { port1, port2 } = new MessageChannel()
  port1.postMessage('unread')
  port2.close()
  await tick()
})
add('message-port-moved-to-context', async () => {
  const { port1, port2 } = new MessageChannel()
  moveMessagePortToContext(port2, vm.createContext()).close()
  port1.close()
  await tick()
})
