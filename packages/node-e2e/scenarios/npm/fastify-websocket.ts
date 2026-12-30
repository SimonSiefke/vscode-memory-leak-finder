import http from 'node:http'
import net from 'node:net'
import { expectError, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { exchange } from './shared-http/exchange.ts'

export const packages = { fastify: '5.12.10', '@fastify/websocket': '11.3.8', ws: '8.23.4' }

let Fastify: any
let websocket: any
let WebSocket: any
let createWebSocketStream: any
let app: any

const createApp = async (options: object = {}) => {
  const instance = Fastify()
  await instance.register(websocket, options)
  instance.get('/echo', { websocket: true }, (socket: any) => {
    socket.on('message', (data: Buffer, isBinary: boolean) => socket.send(data, { binary: isBinary }))
  })
  instance.get('/silent', { websocket: true }, () => {})
  instance.get('/server-close', { websocket: true }, (socket: any) => socket.close(4000, 'bye'))
  instance.get('/server-terminate', { websocket: true }, (socket: any) => socket.on('message', () => socket.terminate()))
  instance.get('/throws', { websocket: true }, () => {
    throw new Error('handler')
  })
  instance.get('/rejects', { websocket: true }, async () => {
    throw new Error('handler')
  })
  instance.get('/signal', { websocket: true }, (socket: any, request: any) => {
    request.signal.addEventListener('abort', noop)
    AbortSignal.any([request.signal, longLivedSignal])
    socket.on('message', () => socket.close())
  })
  instance.get('/iterate', { websocket: true }, async (socket: any) => {
    const stream = createWebSocketStream(socket)
    stream.on('error', noop)
    for await (const _ of stream) break
  })
  instance.get('/hook', { websocket: true, preValidation: async (_: any, reply: any) => reply.code(401).send('no') }, () => {})
  instance.get('/hook-throws', { websocket: true, onRequest: async () => Promise.reject(new Error('hook')) }, () => {})
  instance.get('/timeout', { websocket: true, handlerTimeout: 300_000 }, (socket: any) => socket.on('message', () => socket.close()))
  instance.get('/plain', async () => ({}))
  instance.route({
    method: 'GET',
    url: '/both',
    handler: async () => ({}),
    wsHandler: (socket: any) => socket.on('message', () => socket.close()),
  })
  await instance.ready()
  return instance
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Fastify } = await importPackage('fastify'))
  ;({ default: websocket } = await importPackage('@fastify/websocket'))
  ;({ WebSocket, createWebSocketStream } = await importPackage('ws'))
  app = await createApp()
  await app.listen({ port: 0, host: '127.0.0.1' })
}

const open = async (server: http.Server, path: string, options: object = {}) => {
  const accepted = nextEvent(server, 'connection')
  const client = new WebSocket(`ws://127.0.0.1:${(server.address() as net.AddressInfo).port}${path}`, options)
  client.on('error', noop)
  return { client, closed: Promise.all([waitForClose(client), accepted.then(waitForClose)]) }
}

const connection = (path: string, use: (client: any) => unknown, options?: object, isOpened = true): Scenario => ({
  async run() {
    const { client, closed } = await open(app.server, path, options)
    if (isOpened) await nextEvent(client, 'open')
    await use(client)
    await closed
  },
})
const sendOne = (client: any) => client.send('a')

export const scenarios: Record<string, Scenario> = {
  'client-close': connection('/echo', (client) => client.close()),
  'client-terminate': connection('/echo', (client) => client.terminate()),
  'client-reset': connection('/echo', (client) => client._socket.resetAndDestroy()),
  echo: connection('/echo', async (client) => {
    client.send('a')
    await nextEvent(client, 'message')
    client.close()
  }),
  'echo-large': connection('/echo', async (client) => {
    client.send(Buffer.alloc(1_000_000))
    await nextEvent(client, 'message')
    client.close()
  }),
  'terminate-during-echo': connection('/echo', (client) => {
    client.send(Buffer.alloc(5_000_000))
    client.terminate()
  }),
  'ping-pong': connection('/echo', async (client) => {
    client.ping()
    await nextEvent(client, 'pong')
    client.close()
  }),
  'per-message-deflate': connection('/echo', (client) => client.close(), { perMessageDeflate: true }),
  'invalid-frame': connection('/echo', (client) => client._socket.write(Buffer.from([0xff, 0xff, 0xff]))),
  'server-close': connection('/server-close', noop),
  'server-terminate': connection('/server-terminate', sendOne),
  'handler-throws': connection('/throws', noop),
  'handler-rejects': connection('/rejects', noop),
  'request-signal': connection('/signal', sendOne),
  'request-signal-client-terminate': connection('/signal', (client) => client.terminate()),
  'stream-iteration-early-exit': connection('/iterate', sendOne),
  'handler-timeout': connection('/timeout', sendOne),
  'handler-timeout-terminate': connection('/timeout', (client) => client.terminate()),
  'route-with-both-handlers': connection('/both', sendOne),
  'plain-route-upgrade': connection('/plain', noop),
  'hook-rejects-upgrade': connection('/hook', noop, {}, false),
  'hook-throws-upgrade': connection('/hook-throws', noop, {}, false),
  'unknown-route-upgrade': connection('/unknown', noop, {}, false),
  'plain-request': { run: () => exchange(app.server, '/both') },
  'plain-request-websocket-route': { run: () => exchange(app.server, '/echo', { status: 404 }) },
  'invalid-handshake': {
    async run() {
      const accepted = nextEvent(app.server, 'connection')
      const client = net.connect(app.server.address().port, '127.0.0.1')
      client.on('error', noop)
      const closed = waitForClose(await accepted)
      client.write('GET /echo HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: bad\r\n\r\n')
      client.resume()
      await Promise.all([waitForClose(client), closed])
    },
  },
  'destroy-during-handshake': {
    async run() {
      const accepted = nextEvent(app.server, 'connection')
      const client = net.connect(app.server.address().port, '127.0.0.1')
      client.on('error', noop)
      const closed = waitForClose(await accepted)
      const upgraded = nextEvent(app.server, 'upgrade')
      client.write(
        'GET /echo HTTP/1.1\r\nHost: a\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n' +
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
      )
      await upgraded
      client.destroy()
      await closed
    },
  },
  'inject-websocket': {
    async run() {
      const client = await app.injectWS('/echo')
      client.send('a')
      await nextEvent(client, 'message')
      client.terminate()
    },
  },
  'inject-websocket-rejected': { run: () => expectError(() => app.injectWS('/hook')) },
  'instance-close-with-clients': {
    async run() {
      const instance = await createApp()
      await instance.listen({ port: 0, host: '127.0.0.1' })
      const { client, closed } = await open(instance.server, '/silent')
      await nextEvent(client, 'open')
      await Promise.all([instance.close(), closed])
    },
  },
  'instance-shared-server': {
    async run() {
      const server = http.createServer()
      const instance = await createApp({ options: { server } })
      server.listen(0, '127.0.0.1')
      await nextEvent(server, 'listening')
      const { client, closed } = await open(server, '/silent')
      await nextEvent(client, 'open')
      await Promise.all([instance.close(), closed])
      server.close()
      await waitForClose(server)
    },
  },
}

let longLivedServer: http.Server
scenarios['instance-long-lived-server'] = {
  async setup() {
    longLivedServer = http.createServer()
    longLivedServer.listen(0, '127.0.0.1')
    await nextEvent(longLivedServer, 'listening')
  },
  async run() {
    const instance = await createApp({ options: { server: longLivedServer } })
    const { client, closed } = await open(longLivedServer, '/silent')
    await nextEvent(client, 'open')
    await Promise.all([instance.close(), closed])
  },
  teardown: () => void longLivedServer.close(),
}
