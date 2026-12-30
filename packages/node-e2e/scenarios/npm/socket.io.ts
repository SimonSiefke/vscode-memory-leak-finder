import http from 'node:http'
import net from 'node:net'
import { listen, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { 'socket.io': '4.8.4', 'socket.io-client': '4.8.4' }
let Server: any
let io: any
let Manager: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ Server } = await importPackage('socket.io'))
  ;({ io, Manager } = await importPackage('socket.io-client'))
}

const large = 'large message '.repeat(10_000)

const addHandlers = (server: any) => {
  server.on('connection', (socket: any) => {
    socket.on('echo', (value: unknown, acknowledge: (value: unknown) => void) => acknowledge(value))
    socket.on('no-answer', noop)
    socket.on('leave', () => socket.disconnect())
    socket.on('leave-transport', () => socket.disconnect(true))
    socket.on('drop', () => (socket.conn.transport.socket ?? socket.conn).terminate?.() ?? socket.conn.close(true))
    socket.on('room', async (acknowledge: () => void) => {
      await socket.join(['room', `room-${socket.id}`])
      server.to('room').except(`room-${socket.id}`).emit('news', large)
      server.to('room').emit('news', large)
      await socket.leave('room')
      acknowledge()
    })
    socket.on('ask', (acknowledge: (value: unknown) => void) => socket.emit('question', 'a', acknowledge))
    socket.on('ask-timeout', (acknowledge: (value: unknown) => void) =>
      socket.timeout(10).emit('unanswered', 'a', (error: Error) => acknowledge(error.message)),
    )
  })
  return server
}

const connected = (client: any): Promise<void> => new Promise((resolve) => client.once('connect', resolve))
const disconnected = (client: any): Promise<void> => new Promise((resolve) => client.once('disconnect', resolve))
const engineClosed = (client: any): Promise<void> => {
  const { engine } = client.io
  return new Promise((resolve) => (engine.readyState === 'closed' ? resolve() : engine.once('close', resolve)))
}

const endings: Record<string, (client: any) => Promise<unknown>> = {
  'client-disconnect': async (client) => {
    client.disconnect()
  },
  'server-disconnect': async (client) => {
    client.emit('leave')
    await disconnected(client)
  },
  'server-disconnect-transport': async (client) => {
    client.emit('leave-transport')
    await disconnected(client)
  },
  'connection-dropped': async (client) => {
    client.emit('drop')
    await disconnected(client)
  },
  ack: async (client) => {
    await client.emitWithAck('echo', large)
    client.disconnect()
  },
  'binary-ack': async (client) => {
    await client.emitWithAck('echo', { data: Buffer.alloc(50_000), nested: [Buffer.from('a')] })
    client.disconnect()
  },
  'ack-timeout': async (client) => {
    await new Promise<void>((resolve) => client.timeout(10).emit('no-answer', () => resolve()))
    client.disconnect()
  },
  'ack-never': async (client) => {
    client.emit('no-answer', noop)
    client.emitWithAck('no-answer').catch(noop)
    client.disconnect()
  },
  'server-ack': async (client) => {
    client.on('question', (value: string, acknowledge: (value: string) => void) => acknowledge(value))
    await client.emitWithAck('ask')
    client.disconnect()
  },
  'server-ack-timeout': async (client) => {
    await client.emitWithAck('ask-timeout')
    client.disconnect()
  },
  rooms: async (client) => {
    await client.emitWithAck('room')
    client.disconnect()
  },
  'volatile-compress': async (client) => {
    client.volatile.emit('no-answer', large)
    client.compress(false).emit('no-answer', large)
    client.disconnect()
  },
  'disconnect-connect-again': async (client) => {
    client.disconnect()
    client.connect()
    await connected(client)
    client.disconnect()
  },
  'any-listeners': async (client) => {
    client.onAny(noop)
    client.onAnyOutgoing(noop)
    await client.emitWithAck('echo', 'a')
    client.offAny(noop)
    client.offAnyOutgoing(noop)
    client.disconnect()
  },
}

const transports: Record<string, { client: object; server?: object }> = {
  websocket: { client: { transports: ['websocket'] } },
  polling: { client: { transports: ['polling'], upgrade: false } },
  upgrade: { client: {} },
  recovery: { client: { transports: ['websocket'] }, server: { connectionStateRecovery: {} } },
  deflate: { client: { transports: ['websocket'] }, server: { perMessageDeflate: { threshold: 100 } } },
}

export const scenarios: Record<string, Scenario> = {}

for (const [transport, options] of Object.entries(transports)) {
  for (const [ending, run] of Object.entries(endings)) {
    if (transport === 'recovery' && !/drop|disconnect/.test(ending)) continue
    if (transport === 'deflate' && !/drop|rooms|^ack$/.test(ending)) continue
    let server: any
    let url: string
    scenarios[`${transport}-${ending}`] = {
      async setup() {
        const webServer = http.createServer()
        server = addHandlers(new Server(webServer, options.server))
        url = `http://127.0.0.1:${await listen(webServer)}`
      },
      async run() {
        const client = io(url, { ...options.client, forceNew: true, reconnection: false })
        await connected(client)
        if (transport === 'upgrade' && client.io.engine.transport.name !== 'websocket') {
          await new Promise((resolve) => client.io.engine.once('upgrade', resolve))
        }
        await run(client)
        client.disconnect()
        await engineClosed(client)
      },
      teardown: () => server.close(),
    }
  }
}

const connectFails = (client: any): Promise<Error> => new Promise((resolve) => client.once('connect_error', resolve))

let sharedUrl: string
let sharedServer: any
const useShared = async () => {
  if (sharedServer) return
  const webServer = http.createServer()
  sharedServer = addHandlers(new Server(webServer, { allowRequest: (request: any, done: any) => done(null, !request.headers.reject) }))
  sharedServer.of('/closed').use((_socket: any, next: (error: Error) => void) => next(new Error('denied')))
  sharedServer.of('/closed-later').use((_socket: any, next: (error: Error) => void) => setImmediate(next, new Error('denied')))
  sharedUrl = `http://127.0.0.1:${await listen(webServer)}`
}

const onlyWebSocket = { transports: ['websocket'], forceNew: true, reconnection: false }

const connections: Record<string, () => Promise<unknown>> = {
  'middleware-rejects': async () => {
    const client = io(`${sharedUrl}/closed`, onlyWebSocket)
    await connectFails(client)
    client.disconnect()
  },
  'middleware-rejects-async-polling': async () => {
    const client = io(`${sharedUrl}/closed-later`, { ...onlyWebSocket, transports: ['polling'] })
    await connectFails(client)
    client.disconnect()
  },
  'unknown-namespace': async () => {
    const client = io(`${sharedUrl}/unknown`, onlyWebSocket)
    await connectFails(client)
    client.disconnect()
  },
  'allow-request-rejects-websocket': async () => {
    await connectFails(io(sharedUrl, { ...onlyWebSocket, extraHeaders: { reject: '1' } }))
  },
  'allow-request-rejects-polling': async () => {
    await connectFails(io(sharedUrl, { ...onlyWebSocket, transports: ['polling'], extraHeaders: { reject: '1' } }))
  },
  'connect-refused': async () => {
    await connectFails(io('http://127.0.0.1:1', onlyWebSocket))
  },
  'connect-refused-polling': async () => {
    await connectFails(io('http://127.0.0.1:1', { ...onlyWebSocket, transports: ['polling'] }))
  },
  'try-all-transports': async () => {
    const client = io(sharedUrl, { forceNew: true, reconnection: false, tryAllTransports: true, transports: ['websocket', 'polling'] })
    await connected(client)
    client.disconnect()
  },
  'reconnect-fails': async () => {
    const client = io('http://127.0.0.1:1', { ...onlyWebSocket, reconnection: true, reconnectionAttempts: 3, reconnectionDelay: 1 })
    await new Promise((resolve) => client.io.once('reconnect_failed', resolve))
    client.disconnect()
  },
  'disconnect-during-reconnect-delay': async () => {
    const client = io('http://127.0.0.1:1', { ...onlyWebSocket, reconnection: true })
    await connectFails(client)
    client.disconnect()
  },
  reconnect: async () => {
    const client = io(sharedUrl, { ...onlyWebSocket, reconnection: true, reconnectionDelay: 1 })
    await connected(client)
    const again = connected(client)
    client.io.engine.close()
    await again
    client.disconnect()
  },
  'disconnect-while-connecting': async () => {
    const client = io(sharedUrl, onlyWebSocket)
    client.disconnect()
    await engineClosed(client)
  },
  'disconnect-while-connecting-polling': async () => {
    const client = io(sharedUrl, { ...onlyWebSocket, transports: ['polling'] })
    client.disconnect()
    await engineClosed(client)
  },
  'disconnect-while-upgrading': async () => {
    const client = io(sharedUrl, { forceNew: true, reconnection: false })
    await connected(client)
    client.disconnect()
    await engineClosed(client)
  },
  'buffered-emit-before-connect': async () => {
    const client = io(sharedUrl, { ...onlyWebSocket, autoConnect: false })
    const answer = client.emitWithAck('echo', 'a')
    client.connect()
    await answer
    client.disconnect()
  },
  retries: async () => {
    const client = io(sharedUrl, { ...onlyWebSocket, retries: 2, ackTimeout: 10 })
    await new Promise<void>((resolve) => client.emit('no-answer', () => resolve()))
    client.disconnect()
  },
  'multiplexed-namespaces': async () => {
    const manager = new Manager(sharedUrl, { transports: ['websocket'], reconnection: false })
    const main = manager.socket('/')
    const denied = manager.socket('/closed')
    await Promise.all([connected(main), connectFails(denied)])
    denied.disconnect()
    main.disconnect()
  },
  'shared-manager-reconnect': async () => {
    const client = io(sharedUrl, { transports: ['websocket'] })
    if (!client.connected) await connected(client)
    client.on('news', noop)
    client.off('news', noop)
    client.once('never', noop)
    client.off('never')
    client.disconnect()
  },
  'raw-invalid-packet': async () => {
    const response = await fetch(`${sharedUrl}/socket.io/?EIO=4&transport=polling`)
    const { sid } = JSON.parse((await response.text()).slice(1))
    const url = `${sharedUrl}/socket.io/?EIO=4&transport=polling&sid=${sid}`
    await (await fetch(url, { method: 'POST', body: '4x' })).text()
    // The server waits for a poll to deliver the close packet.
    await (await fetch(url)).text()
  },
  'raw-overlapping-polls': async () => {
    const response = await fetch(`${sharedUrl}/socket.io/?EIO=4&transport=polling`)
    const { sid } = JSON.parse((await response.text()).slice(1))
    const url = `${sharedUrl}/socket.io/?EIO=4&transport=polling&sid=${sid}`
    await Promise.allSettled([fetch(url).then((result) => result.text()), fetch(url).then((result) => result.text())])
  },
  'raw-poll-aborted': async () => {
    const response = await fetch(`${sharedUrl}/socket.io/?EIO=4&transport=polling`)
    const { sid } = JSON.parse((await response.text()).slice(1))
    const conn = sharedServer.engine.clients[sid]
    const closed = new Promise((resolve) => conn.once('close', resolve))
    const request = http.get(`${sharedUrl}/socket.io/?EIO=4&transport=polling&sid=${sid}`)
    request.on('error', noop)
    conn.transport.once('ready', () => request.destroy())
    await closed
  },
  'serve-client-aborted': async () => {
    const request = http.get(`${sharedUrl}/socket.io/socket.io.js`, { headers: { 'accept-encoding': 'gzip' } })
    request.on('error', noop)
    const response = await nextEvent(request, 'response')
    response.destroy()
    await new Promise<void>((resolve) => (request.closed ? resolve() : request.once('close', resolve)))
  },
}
for (const [name, run] of Object.entries(connections)) scenarios[name] = { setup: useShared, run }

// A server that accepts connections and never answers, like an overloaded or hanging backend.
let hangingUrl: string
let accepted = 0
const useHanging = async () => {
  if (hangingUrl) return
  const server = net.createServer((socket) => {
    accepted++
    socket.on('error', noop).resume()
  })
  hangingUrl = `http://127.0.0.1:${await listen(server)}`
}
for (const transport of ['websocket', 'polling']) {
  scenarios[`hanging-server-${transport}-timeout`] = {
    setup: useHanging,
    async run() {
      const client = io(hangingUrl, { ...onlyWebSocket, transports: [transport], timeout: 20 })
      await connectFails(client)
      client.disconnect()
    },
  }
  scenarios[`hanging-server-${transport}-disconnect`] = {
    setup: useHanging,
    async run() {
      const client = io(hangingUrl, { ...onlyWebSocket, transports: [transport] })
      const before = accepted
      while (accepted === before) await new Promise(setImmediate)
      client.disconnect()
    },
  }
}
