import { EventEmitter } from 'node:events'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import { listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { endless, exchange, type Request } from './shared-http/exchange.ts'

export const packages = { fastify: '5.12.10', '@fastify/reply-from': '12.9.2', '@fastify/http-proxy': '11.7.2', ws: '8.23.4' }

let Fastify: any
let replyFrom: any
let httpProxy: any
let WebSocket: any
let WebSocketServer: any
let upstream: http.Server
let upstream2: http2.Http2Server
let upstreamUrl: string
let upstream2Url: string
let websocketUpstream: any
const apps: Record<string, any> = {}
const reconnects = new EventEmitter()

const unavailable = new Map<string, number>()
const respond = (request: any, response: any) => {
  const path = request.url.replace(/^\/proxy/, '')
  request.resume()
  if (path === '/wait') return
  if (path === '/endless') return endless().on('error', noop).pipe(response)
  // A stream closed without an error code gets no reply from the proxy, so the client would wait forever.
  if (path === '/reset') return request.stream ? request.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : request.socket.destroy()
  if (path === '/cut') return response.write('a', () => (request.stream ?? request.socket).destroy())
  if (path === '/unavailable-once') {
    const count = unavailable.get(path) ?? 0
    unavailable.set(path, count + 1)
    if (count % 2 === 0) return response.writeHead(503, { 'retry-after': '1' }).end()
  }
  if (path === '/events') response.setHeader('content-type', 'text/event-stream')
  if (path === '/error') response.statusCode = 500
  if (path === '/redirect') return response.writeHead(302, { location: '/' }).end()
  request.on('end', () => response.end('x'.repeat(1000)))
}

const transports: Record<string, () => object> = {
  undici: () => ({ base: upstreamUrl, undici: { keepAliveTimeout: 60_000 }, destroyAgent: true }),
  http: () => ({ base: upstreamUrl, http: { agentOptions: { keepAlive: true } }, destroyAgent: true }),
  http2: () => ({ base: upstream2Url, http2: true }),
}

const createApp = async (options: object) => {
  const app = Fastify()
  await app.register(replyFrom, options)
  app.addContentTypeParser('application/x-stream', (_: any, payload: any, done: any) => done(null, payload))
  app.all('/proxy/*', (_: any, reply: any) => reply.from())
  app.all('/timeout', (_: any, reply: any) => reply.from('/wait', { timeout: 20 }))
  app.all('/on-error', (_: any, reply: any) =>
    reply.from('/reset', { onError: (current: any) => current.code(502).send({ failed: true }) }),
  )
  app.all('/on-response', (_: any, reply: any) =>
    reply.from('/', { onResponse: (_: any, current: any, response: any) => current.send(response.stream) }),
  )
  app.all('/rewrite', (_: any, reply: any) =>
    reply.from('/', {
      rewriteHeaders: (headers: any) => ({ ...headers, extra: 'a' }),
      rewriteRequestHeaders: (_: any, headers: any) => ({ ...headers, extra: 'b' }),
      queryString: { a: 'b' },
    }),
  )
  app.all('/async-upstream', (_: any, reply: any) => reply.from('/', { getUpstream: async (_: any, base: string) => base }))
  await app.ready()
  return app
}

const createProxy = async (options: object) => {
  const app = Fastify()
  await app.register(httpProxy, { prefix: '/proxy', ...options })
  await app.listen({ port: 0, host: '127.0.0.1' })
  return app
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Fastify } = await importPackage('fastify'))
  ;({ default: replyFrom } = await importPackage('@fastify/reply-from'))
  ;({ default: httpProxy } = await importPackage('@fastify/http-proxy'))
  ;({ WebSocket, WebSocketServer } = await importPackage('ws'))
  upstream = http.createServer(respond)
  websocketUpstream = new WebSocketServer({ server: upstream })
  websocketUpstream.on('connection', (socket: any) => {
    socket.on('error', noop)
    socket.on('message', (data: Buffer) => {
      const text = data.toString()
      if (text === 'close') socket.close()
      else if (text === 'terminate') socket.terminate()
      else socket.send(data)
    })
  })
  upstreamUrl = `http://127.0.0.1:${await listen(upstream)}`
  upstream2 = http2.createServer(respond)
  upstream2.on('sessionError', noop)
  upstream2Url = `http://127.0.0.1:${await listen(upstream2 as any)}`
  for (const [name, options] of Object.entries(transports)) {
    apps[name] = await createApp(options())
    await apps[name].listen({ port: 0, host: '127.0.0.1' })
  }
  apps.proxy = await createProxy({ upstream: upstreamUrl, websocket: true })
  apps.reconnect = await createProxy({
    upstream: upstreamUrl,
    websocket: true,
    wsReconnect: { pingInterval: 1000, reconnectInterval: 100, maxReconnectionRetries: 3, connectionTimeout: 1000, reconnectOnClose: true },
    wsHooks: { onReconnect: () => reconnects.emit('reconnect') },
  })
  apps.unreachable = await createProxy({ upstream: 'http://127.0.0.1:1', websocket: true })
}

export const scenarios: Record<string, Scenario> = {}

const streamHeaders = { 'Content-Type': 'application/x-stream' }
const requests: Record<string, [path: string, request?: Request]> = {
  get: ['/proxy/'],
  'post-json': ['/proxy/', { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } }],
  'post-stream': ['/proxy/', { method: 'POST', body: 'x'.repeat(300_000), headers: streamHeaders }],
  'post-stream-cut-off': ['/proxy/', { method: 'POST', body: 'x'.repeat(300_000), headers: streamHeaders, ending: 'during-request' }],
  'post-stream-upstream-reset': ['/proxy/reset', { method: 'POST', body: 'x'.repeat(300_000), headers: streamHeaders, status: 500 }],
  'upstream-error': ['/proxy/error', { status: 500 }],
  'upstream-redirect': ['/proxy/redirect', { status: 302 }],
  'upstream-reset': ['/proxy/reset', { status: 500 }],
  'upstream-cut': ['/proxy/cut'],
  'upstream-timeout': ['/timeout', { status: 504 }],
  'upstream-unavailable-retry': ['/proxy/unavailable-once'],
  'event-stream': ['/proxy/events'],
  'on-error': ['/on-error', { status: 502 }],
  'on-response': ['/on-response'],
  rewrite: ['/rewrite'],
  'async-upstream': ['/async-upstream'],
  'client-cut-reply': ['/proxy/endless', { ending: 'during-reply' }],
  'client-cut-headers': ['/proxy/', { ending: 'during-handler' }],
}
for (const transport of Object.keys(transports)) {
  for (const [name, [path, request]] of Object.entries(requests)) {
    scenarios[`${transport}-${name}`] = {
      run: () => exchange(apps[transport].server, path, request),
    }
  }
  scenarios[`${transport}-instance`] = {
    async run() {
      const app = await createApp(transports[transport]())
      await app.listen({ port: 0, host: '127.0.0.1' })
      await exchange(app.server, '/proxy/')
      await app.close()
    },
  }
}

const connect = (app: string, use: (client: any) => unknown, upstreamConnects = true, isOpened = true): Scenario => ({
  async run() {
    const accepted = nextEvent(apps[app].server, 'connection')
    const upstreamAccepted = upstreamConnects && nextEvent(websocketUpstream, 'connection')
    const client = new WebSocket(`ws://127.0.0.1:${(apps[app].server.address() as net.AddressInfo).port}/proxy/`)
    client.on('error', noop)
    const closed = [waitForClose(client), accepted.then(waitForClose)]
    if (upstreamConnects && app !== 'reconnect') closed.push((upstreamAccepted as Promise<any>).then(waitForClose))
    if (isOpened) await nextEvent(client, 'open')
    await use(client)
    await Promise.all(closed)
  },
})
for (const app of ['proxy', 'reconnect']) {
  Object.assign(scenarios, {
    [`websocket-${app}-echo`]: connect(app, async (client) => {
      client.send('a')
      await nextEvent(client, 'message')
      client.close()
    }),
    [`websocket-${app}-client-close`]: connect(app, (client) => client.close()),
    [`websocket-${app}-client-terminate`]: connect(app, async (client) => {
      client.send('a')
      await nextEvent(client, 'message')
      client.terminate()
    }),
  })
}
scenarios['websocket-proxy-upstream-close'] = connect('proxy', (client) => client.send('close'))
scenarios['websocket-proxy-upstream-terminate'] = connect('proxy', (client) => client.send('terminate'))
scenarios['websocket-proxy-unreachable'] = connect('unreachable', noop, false)

const reconnect = async (client: any, ending: string) => {
  const reconnected = nextEvent(reconnects, 'reconnect')
  client.send(ending)
  await reconnected
  client.send('a')
  await nextEvent(client, 'message')
}
scenarios['websocket-reconnect-after-upstream-close'] = connect('reconnect', async (client) => {
  await reconnect(client, 'close')
  client.close()
})
scenarios['websocket-reconnect-after-upstream-terminate'] = connect('reconnect', async (client) => {
  await reconnect(client, 'terminate')
  client.terminate()
})

let longLivedClient: any
scenarios['websocket-reconnect-long-lived-client'] = {
  async setup() {
    longLivedClient = new WebSocket(`ws://127.0.0.1:${apps.reconnect.server.address().port}/proxy/`)
    await nextEvent(longLivedClient, 'open')
    longLivedClient.send('a')
    await nextEvent(longLivedClient, 'message')
  },
  run: () => reconnect(longLivedClient, 'terminate'),
  teardown: () => longLivedClient.terminate(),
}
scenarios['http-proxy-get'] = { run: () => exchange(apps.proxy.server, '/proxy/') }
scenarios['http-proxy-post'] = {
  run: () => exchange(apps.proxy.server, '/proxy/', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } }),
}
scenarios['http-proxy-unreachable'] = { run: () => exchange(apps.unreachable.server, '/proxy/', { status: 500 }) }
scenarios['http-proxy-instance'] = {
  async run() {
    const app = await createProxy({ upstream: upstreamUrl, websocket: true, destroyAgent: true })
    await exchange(app.server, '/proxy/')
    await app.close()
  },
}
