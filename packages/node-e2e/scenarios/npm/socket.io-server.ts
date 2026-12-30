import http from 'node:http'
import { listen, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'socket.io': '4.8.4', 'socket.io-client': '4.8.4' }
let Server: any
let io: any
let Manager: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ Server } = await importPackage('socket.io'))
  ;({ io, Manager } = await importPackage('socket.io-client'))
}

export const scenarios: Record<string, Scenario> = {}

const connected = (client: any): Promise<void> => new Promise((resolve) => client.once('connect', resolve))
const disconnected = (emitter: any): Promise<void> => new Promise((resolve) => emitter.once('disconnect', resolve))
const options = { transports: ['websocket'], forceNew: true, reconnection: false }

const start = async (serverOptions: object = {}) => {
  const webServer = http.createServer()
  const server = new Server(webServer, serverOptions)
  const url = `http://127.0.0.1:${await listen(webServer)}`
  return { server, url, webServer }
}

for (const [name, serverOptions] of Object.entries({
  plain: {},
  recovery: { connectionStateRecovery: {} },
  deflate: { perMessageDeflate: true, httpCompression: true },
  cors: { cors: { origin: '*' }, cookie: true },
})) {
  scenarios[`${name}-create-close`] = {
    async run() {
      const { server } = await start(serverOptions)
      await server.close()
    },
  }
  scenarios[`${name}-close-open-clients`] = {
    async run() {
      const { server, url } = await start(serverOptions)
      const client = io(url, options)
      await connected(client)
      const closed = disconnected(client)
      await Promise.all([server.close(), closed])
    },
  }
}

const dynamic: Record<string, { server: object; child: (server: any) => void }> = {
  regex: { server: { cleanupEmptyChildNamespaces: true }, child: (server) => server.of(/^\/room-\d+$/).on('connection', noop) },
  function: {
    server: { cleanupEmptyChildNamespaces: true },
    child: (server) => server.of((_name: string, _auth: object, next: any) => setImmediate(next, null, true)).on('connection', noop),
  },
  'recovery-regex': {
    server: { cleanupEmptyChildNamespaces: true, connectionStateRecovery: { maxDisconnectionDuration: 1 } },
    child: (server) => server.of(/^\/room-\d+$/).on('connection', noop),
  },
}
for (const [name, { child, server: serverOptions }] of Object.entries(dynamic)) {
  let current: Awaited<ReturnType<typeof start>>
  let count = 0
  scenarios[`dynamic-namespace-${name}`] = {
    async setup() {
      current = await start(serverOptions)
      child(current.server)
    },
    async run() {
      const path = `/room-${count++}`
      const client = io(current.url + path, options)
      await connected(client)
      const serverSocket = [...current.server._nsps.get(path).sockets.values()][0] as any
      const closed = disconnected(serverSocket)
      client.disconnect()
      await closed
    },
    teardown: () => current.server.close(),
  }
}

let rejecting: Awaited<ReturnType<typeof start>>
let rejected = 0
scenarios['dynamic-namespace-middleware-rejects'] = {
  async setup() {
    rejecting = await start({ cleanupEmptyChildNamespaces: true })
    rejecting.server.of(/^\/room-\d+$/).use((_socket: any, next: (error: Error) => void) => next(new Error('denied')))
  },
  async run() {
    const client = io(`${rejecting.url}/room-${rejected++}`, options)
    await new Promise((resolve) => client.once('connect_error', resolve))
    client.disconnect()
  },
  teardown: () => rejecting.server.close(),
}

// One client stays connected while the server or the client repeats an operation.
let long: Awaited<ReturnType<typeof start>>
let client: any
let serverSocket: any
let namespaces = 0
const useLongLived = async () => {
  if (long) return
  long = await start({ cleanupEmptyChildNamespaces: true })
  long.server.of(/^\/room-\d+$/)
  long.server.on('connection', (socket: any) => {
    serverSocket ??= socket
    socket.on('echo', (value: unknown, acknowledge: (value: unknown) => void) => acknowledge(value))
    socket.on('no-answer', noop)
  })
  client = io(long.url, options)
  client.on('question', (value: unknown, acknowledge: (value: unknown) => void) => acknowledge(value))
  client.on('news', noop)
  await connected(client)
}

const longLived: Record<string, () => Promise<unknown>> = {
  'client-ack': () => client.emitWithAck('echo', 'a'),
  'client-ack-timeout': () => client.timeout(5).emitWithAck('no-answer', 'a').catch(noop),
  'client-binary-ack': () => client.emitWithAck('echo', Buffer.alloc(1000)),
  'server-ack': () => serverSocket.emitWithAck('question', 'a'),
  'server-ack-timeout': () => serverSocket.timeout(5).emitWithAck('unanswered', 'a').catch(noop),
  'broadcast-ack': () => long.server.timeout(5000).emitWithAck('question', 'a'),
  'broadcast-ack-timeout': () => long.server.timeout(5).emitWithAck('unanswered', 'a').catch(noop),
  'room-broadcast-ack-timeout': () => long.server.to(serverSocket.id).timeout(5).emitWithAck('unanswered', 'a').catch(noop),
  'remote-socket-ack-timeout': async () => {
    const [remote] = await long.server.in(serverSocket.id).fetchSockets()
    await remote.timeout(5).emitWithAck('unanswered', 'a').catch(noop)
  },
  rooms: async () => {
    const room = `room-${namespaces++}`
    await serverSocket.join(room)
    long.server.to(room).emit('news', 'a')
    long.server.in(room).socketsLeave(room)
    await client.emitWithAck('echo', 'a')
  },
  'client-listeners': async () => {
    const listener = () => {}
    client.on('news', listener)
    client.onAny(listener)
    long.server.emit('news', 'a')
    await client.emitWithAck('echo', 'a')
    client.off('news', listener)
    client.offAny(listener)
  },
  'server-listeners': async () => {
    const listener = () => {}
    serverSocket.on('echo', listener)
    serverSocket.onAny(listener)
    await client.emitWithAck('echo', 'a')
    serverSocket.off('echo', listener)
    serverSocket.offAny(listener)
  },
  'client-namespace-same-name': async () => {
    const socket = client.io.socket('/room-1')
    socket.connect()
    if (!socket.connected) await connected(socket)
    socket.disconnect()
    await client.emitWithAck('echo', 'a')
  },
  'client-namespace-new-name': async () => {
    const socket = client.io.socket(`/room-${namespaces++}`)
    await connected(socket)
    socket.disconnect()
    await client.emitWithAck('echo', 'a')
  },
}
for (const [name, run] of Object.entries(longLived)) scenarios[`long-lived-${name}`] = { setup: useLongLived, run }

scenarios['manager-create-close'] = {
  setup: useLongLived,
  async run() {
    const manager = new Manager(long.url, { transports: ['websocket'], reconnection: false, autoConnect: false })
    const socket = manager.socket('/')
    const ready = connected(socket)
    socket.connect()
    await ready
    socket.disconnect()
    manager._close()
  },
}
