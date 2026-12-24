import crypto from 'node:crypto'
import { writeFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { Duplex, duplexPair } from 'node:stream'
import tls from 'node:tls'
import { cert, key } from '../src/certificate.ts'
import { callback, ignoreError, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = [
  'http2-connection-socket-destroy',
  'http2-connection-socket-destroy-secure',
  'tls-context-options',
  'tls-over-duplex-end',
]

export const scenarios: Record<string, Scenario> = {}
const host = '127.0.0.1'

// The server is shared by all cycles of a scenario, so everything it keeps per connection shows up.
const withServer = (name: string, create: () => net.Server, run: (port: number, server: any) => unknown) => {
  let server: net.Server
  let port = 0
  scenarios[name] = {
    async setup() {
      server = create()
      port = await listen(server)
    },
    run: () => run(port, server),
    teardown() {
      ;(server as any).closeAllConnections?.()
      server.close()
    },
  }
}
const ended = async (socket: net.Socket) => {
  socket.on('error', noop)
  await waitForClose(socket.resume())
}

// http: server side limits and unusual requests
const raw = (request: string) => async (port: number) => {
  const socket = net.connect(port, host)
  socket.write(request)
  await ended(socket)
}
const serverOptions: Record<string, http.ServerOptions> = {
  timeouts: { headersTimeout: 20, requestTimeout: 20, connectionsCheckingInterval: 5 },
  'keep-alive': { keepAlive: true, keepAliveTimeout: 5, keepAliveTimeoutBuffer: 1 } as http.ServerOptions,
}
const createHttp = (options: http.ServerOptions, handler: http.RequestListener = (request, response) => void response.end('ok')) => {
  return http.createServer(options, handler)
}
withServer('http-headers-timeout', () => createHttp(serverOptions.timeouts), raw('GET / HTTP/1.1\r\nhost: a\r\n'))
withServer(
  'http-request-timeout',
  () => createHttp(serverOptions.timeouts, noop),
  raw('POST / HTTP/1.1\r\nhost: a\r\ncontent-length: 5\r\n\r\na'),
)
withServer('http-keep-alive-timeout', () => createHttp(serverOptions['keep-alive']), raw('GET / HTTP/1.1\r\nhost: a\r\n\r\n'))
withServer('http-invalid-request', () => createHttp({}), raw('invalid\r\n\r\n'))
withServer('http-header-overflow', () => createHttp({ maxHeaderSize: 100 }), raw(`GET / HTTP/1.1\r\na: ${'a'.repeat(500)}\r\n\r\n`))
withServer('http-missing-host', () => createHttp({}), raw('GET / HTTP/1.1\r\n\r\n'))
withServer(
  'http-pipelined',
  () => createHttp({}),
  raw('GET / HTTP/1.1\r\nhost: a\r\n\r\n'.repeat(3) + 'GET / HTTP/1.1\r\nhost: a\r\nconnection: close\r\n\r\n'),
)
withServer(
  'http-pipelined-destroy',
  () => createHttp({}, (request, response) => void setImmediate(() => (response.on('error', noop), request.socket.destroy()))),
  raw('GET / HTTP/1.1\r\nhost: a\r\n\r\n'.repeat(3)),
)
withServer(
  'http-max-requests-per-socket',
  () => Object.assign(createHttp({}), { maxRequestsPerSocket: 1 }),
  raw('GET / HTTP/1.1\r\nhost: a\r\n\r\n' + 'GET / HTTP/1.1\r\nhost: a\r\nconnection: close\r\n\r\n'),
)
withServer(
  'http-connect-method',
  () => createHttp({}).on('connect', (request, socket) => socket.on('error', noop).end('HTTP/1.1 200 OK\r\n\r\n')),
  async (port) => {
    const request = http.request({ port, host, method: 'CONNECT', path: 'a:1', signal: longLivedSignal })
    request.end()
    const [socket] = await new Promise<any[]>((resolve) => request.once('connect', (response, value) => resolve([value])))
    await ended(socket)
  },
)
withServer('http-connect-method-unhandled', () => createHttp({}), raw('CONNECT a:1 HTTP/1.1\r\nhost: a\r\n\r\n'))
withServer(
  'http-upgrade-abandoned',
  () => createHttp({}).on('upgrade', (request, socket) => socket.destroy()),
  raw('GET / HTTP/1.1\r\nhost: a\r\nconnection: upgrade\r\nupgrade: a\r\n\r\n'),
)
withServer(
  'http-check-continue',
  () => createHttp({}).on('checkContinue', (request, response) => (response.writeContinue(), response.end('ok'))),
  raw('POST / HTTP/1.1\r\nhost: a\r\nexpect: 100-continue\r\ncontent-length: 0\r\nconnection: close\r\n\r\n'),
)
withServer(
  'http-response-pipe-client-gone',
  () =>
    createHttp({}, (request, response) => {
      response.on('error', noop)
      new Duplex({
        read() {
          this.push(Buffer.alloc(10_000))
        },
        write: noop,
      })
        .on('error', noop)
        .pipe(response)
    }),
  async (port) => {
    const request = http.get({ port, host }).on('error', noop)
    const response = await nextEvent(request, 'response')
    response.on('error', noop)
    request.destroy()
    await waitForClose(request)
  },
)
withServer(
  'http-set-timeout-callbacks',
  () =>
    createHttp(
      {},
      (request, response) => (request.setTimeout(300_000, () => {}), response.setTimeout(300_000, () => {}), response.end('ok')),
    ),
  async (port) => {
    const request = http.get({ port, host, agent: keepAlive })
    request.setTimeout(300_000, () => {})
    await ended(await nextEvent(request, 'response'))
  },
)
withServer(
  'http-header-api',
  () => createHttp({}),
  async (port) => {
    const request = http.request({ port, host, agent: keepAlive })
    request.setHeader('a', ['b'])
    request.appendHeader('a', 'c')
    request.removeHeader('a')
    request.setNoDelay(true)
    request.setSocketKeepAlive(true)
    request.flushHeaders()
    request.end()
    const response = await nextEvent(request, 'response')
    response.headersDistinct
    response.trailersDistinct
    await ended(response)
  },
)
withServer(
  'http-legacy-abort',
  () => createHttp({}, noop),
  async (port) => {
    const request = http.get({ port, host, agent: keepAlive }).on('error', noop)
    await nextEvent(request, 'socket')
    request.abort()
    await waitForClose(request)
  },
)
withServer(
  'http-agent-queue-abort',
  () => createHttp({}),
  async (port) => {
    const agent = new http.Agent({ maxSockets: 1 })
    const requests = [1, 2, 3].map(() => http.get({ port, host, agent }).on('error', noop))
    requests[1].destroy()
    requests[0].on('response', (response) => response.resume())
    requests[2].on('response', (response) => response.resume())
    await Promise.all(requests.map((request) => waitForClose(request)))
  },
)
withServer(
  'http-agent-dynamic-names',
  () => createHttp({}),
  async (port) => {
    // Every name creates new entries in the shared agent.
    const request = http.get({
      port,
      host,
      agent: keepAlive,
      localAddress: host,
      family: 4,
      socketPath: undefined,
      name: Math.random(),
    } as any)
    await ended(await nextEvent(request, 'response'))
  },
)
withServer(
  'http-agent-dynamic-hosts',
  () => createHttp({ keepAliveTimeout: 1 }),
  async (port) => {
    const lookup = (name: string, options: any, done: any) =>
      options.all ? done(null, [{ address: host, family: 4 }]) : done(null, host, 4)
    const request = http.get({ port, host: `${Math.random()}.test`, agent: closing, lookup } as any)
    await ended(await nextEvent(request, 'response'))
  },
)
const keepAlive = new http.Agent({ keepAlive: true })
const closing = new http.Agent()
// Uses 'close' instead of 'response', because the client only sees it when the server gives up.
const proxyScenario = (name: string, secure: boolean, connect: (request: http.IncomingMessage, socket: Duplex, port: number) => void) => {
  let target: net.Server
  let proxy: http.Server
  let agent: http.Agent
  let port = 0
  scenarios[`proxy-${name}`] = {
    async setup() {
      target = secure ? https.createServer({ cert, key }, (request, response) => void response.end('ok')) : createHttp({})
      port = await listen(target)
      proxy = http.createServer((request, response) => {
        request.pipe(
          http.request(request.url!, { method: request.method, headers: request.headers }, (incoming) => incoming.pipe(response)),
        )
      })
      proxy.on('connect', (request, socket) => connect(request, socket.on('error', noop), port))
      const url = `http://user:password@${host}:${await listen(proxy)}`
      agent = new (secure ? https : http).Agent({ proxyEnv: { HTTP_PROXY: url, HTTPS_PROXY: url }, ca: cert } as any)
    },
    async run() {
      const request = (secure ? https : (http as any)).get({ host, port, agent, ca: cert, timeout: 300_000 }).on('error', noop)
      request.on('response', (response: http.IncomingMessage) => response.resume())
      await waitForClose(request)
    },
    teardown() {
      proxy.closeAllConnections()
      proxy.close()
      target.close()
    },
  }
}
proxyScenario('http', false, noop)
proxyScenario('https-tunnel', true, (request, socket, port) => {
  const upstream = net.connect(port, host, () => {
    socket.write('HTTP/1.1 200 OK\r\n\r\n')
    upstream.pipe(socket).pipe(upstream)
  })
  upstream.on('error', noop)
  // Sockets of an HTTP server stay half-open until they are ended.
  upstream.on('close', () => socket.destroy())
})
proxyScenario('https-rejected', true, (request, socket) => socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n'))
proxyScenario('https-dropped', true, (request, socket) => socket.destroy())

// tls: features that keep state per session, server or context
const secureServer = (options: tls.TlsOptions = {}) => {
  const server = tls.createServer({ cert, key, ...options }, (socket) => void socket.on('error', noop).end('a'))
  return server.on('tlsClientError', (error, socket) => socket.destroy())
}
const connectTls = (port: number, options: tls.ConnectionOptions = {}) => ended(tls.connect({ port, host, ca: cert, ...options }))
withServer(
  'tls-keylog',
  () => secureServer().on('keylog', noop),
  (port) => ended(tls.connect({ port, host, ca: cert }).on('keylog', noop)),
)
withServer(
  'tls-ocsp',
  () => secureServer().on('OCSPRequest', (certificate, issuer, done) => done(null, Buffer.from('a'))),
  (port) => connectTls(port, { requestOCSP: true } as any),
)
withServer(
  'tls-session-callbacks',
  () => {
    return secureServer({ maxVersion: 'TLSv1.2', secureOptions: crypto.constants.SSL_OP_NO_TICKET })
      .on('newSession', (id, data, done) => done())
      .on('resumeSession', (id, done) => done(null, null as any))
  },
  async (port) => {
    let session: Buffer | undefined
    const first = tls.connect({ port, host, ca: cert }).on('session', (value) => (session = value))
    await ended(first)
    await connectTls(port, { session })
  },
)
const psk = { ciphers: 'PSK', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' } as const
const pskKey = Buffer.alloc(16, 1)
withServer(
  'tls-psk',
  () => secureServer({ ...psk, cert: undefined, key: undefined, pskIdentityHint: 'a', pskCallback: () => pskKey } as any),
  (port) => connectTls(port, { ...psk, pskCallback: () => ({ psk: pskKey, identity: 'a' }), checkServerIdentity: noop as any }),
)
withServer(
  'tls-alpn-callback',
  () => secureServer({ ALPNCallback: () => 'a' } as any),
  (port) => connectTls(port, { ALPNProtocols: ['a'] }),
)
withServer('tls-add-context', secureServer, (port, server: tls.Server) => {
  // Contexts for the same name replace each other from the point of view of the user.
  server.addContext('localhost', { cert, key })
  return connectTls(port, { servername: 'localhost' })
})
withServer('tls-ticket-keys', secureServer, (port, server: tls.Server) => server.setTicketKeys(server.getTicketKeys()))
withServer(
  'tls-sni-error',
  () => secureServer({ SNICallback: (name, done) => done(new Error('stop')) }),
  (port) => connectTls(port, { servername: 'localhost' }),
)
withServer(
  'tls-client-handshake-timeout',
  () => net.createServer((socket) => void setImmediate(() => socket.destroy())),
  (port) => connectTls(port),
)
withServer(
  'tls-server-handshake-timeout',
  () => secureServer({ handshakeTimeout: 5 }),
  (port) => ended(net.connect(port, host)),
)
withServer('tls-max-fragment', secureServer, (port) => connectTls(port, { minDHSize: 1, highWaterMark: 10 } as any))
const tlsOverStream = (run: (client: tls.TLSSocket, server: tls.TLSSocket) => unknown) => async () => {
  const [a, b] = (duplexPair as any)() as Duplex[]
  const server = new tls.TLSSocket(a as any, { isServer: true, secureContext: context })
  const client = tls.connect({ socket: b as any, ca: cert, host: 'localhost' } as any)
  server.on('error', noop)
  client.on('error', noop)
  await nextEvent(client, 'secureConnect')
  await run(client, server)
}
const context = tls.createSecureContext({ cert, key })
scenarios['tls-over-duplex-end'] = {
  run: tlsOverStream(async (client, server) => {
    const closed = waitForClose(client)
    server.resume().end('a')
    client.resume().end('a')
    await closed
  }),
}
scenarios['tls-over-duplex-destroy'] = {
  run: tlsOverStream(async (client, server) => {
    const closed = Promise.all([waitForClose(client), waitForClose(server)])
    client.destroy()
    server.destroy()
    await closed
  }),
}
scenarios['tls-ca-certificates'] = { run: () => (tls as any).getCACertificates?.('bundled') }
scenarios['tls-invalid-context'] = { run: () => ignoreError(() => tls.createSecureContext({ cert: 'invalid', key: 'invalid' })) }
scenarios['tls-context-options'] = {
  run: () =>
    tls.createSecureContext({ cert, key, ca: [cert], ecdhCurve: 'P-256', dhparam: 'auto', sessionIdContext: 'a', ciphers: 'HIGH' }),
}

// net
const sink = () => net.createServer((socket) => void socket.on('error', noop).resume().end('a'))
withServer('net-on-read-buffer', sink, (port) =>
  ended(net.connect({ port, host, onread: { buffer: Buffer.alloc(100), callback: () => true } })),
)
withServer(
  'net-block-list',
  () => {
    const blockList = new net.BlockList()
    blockList.addAddress(host)
    return net.createServer({ blockList } as any, noop)
  },
  (port) => ended(net.connect(port, host)),
)
withServer('net-client-block-list', sink, (port) => {
  const blockList = new net.BlockList()
  blockList.addAddress(host)
  return ended(net.connect({ port, host, blockList } as any))
})
withServer('net-auto-select-family', sink, (port) =>
  ended(
    net.connect({
      port,
      host: 'example.test',
      autoSelectFamily: true,
      autoSelectFamilyAttemptTimeout: 20,
      signal: longLivedSignal,
      lookup: (name: string, options: any, done: any) =>
        done(null, [
          { address: '::1', family: 6 },
          { address: host, family: 4 },
        ]),
    } as any),
  ),
)
scenarios['net-auto-select-family-all-fail'] = {
  run: () =>
    ended(
      net.connect({
        port: 1,
        host: 'example.test',
        autoSelectFamily: true,
        lookup: (name: string, options: any, done: any) =>
          done(null, [
            { address: '::1', family: 6 },
            { address: host, family: 4 },
          ]),
      } as any),
    ),
}
withServer('net-get-connections', sink, (port, server) => callback((done) => server.getConnections(done)))
withServer('net-server-ref', sink, (port, server) => server.unref().ref())
withServer('net-socket-options', sink, async (port) => {
  const socket = net.connect(port, host)
  await nextEvent(socket, 'connect')
  socket.setKeepAlive(true, 1000)
  socket.setNoDelay()
  socket.unref().ref()
  socket.address()
  await ended(socket)
})
withServer('net-timeout-callback-removed', sink, async (port) => {
  const socket = net.connect(port, host)
  const listener = () => {}
  socket.setTimeout(300_000, listener)
  socket.setTimeout(0, listener)
  await ended(socket)
})
withServer('net-write-after-end', sink, async (port) => {
  const socket = net.connect(port, host).on('error', noop)
  socket.end()
  socket.write('a', noop)
  await waitForClose(socket.resume())
})
scenarios['net-listen-abort'] = {
  async run() {
    const controller = new AbortController()
    const server = net.createServer().listen({ port: 0, host, signal: controller.signal })
    await nextEvent(server, 'listening')
    controller.abort()
    await waitForClose(server)
  },
}
scenarios['net-bound-socket'] = { run: () => (net as any).BoundSocket && new (net as any).BoundSocket({ port: 0, host }).close() }
scenarios['net-async-dispose'] = {
  async run() {
    const server = net.createServer()
    await listen(server)
    await (server as any)[Symbol.asyncDispose]()
  },
}

// http2
// The file and push scenarios fail with SIGSEGV on Node.js 24 to 27: taking a heap snapshot crashes after respondWithFile.
const handler = (stream: http2.ServerHttp2Stream, headers: http2.IncomingHttpHeaders) => {
  stream.on('error', noop)
  const path = headers[':path']
  if (path === '/file') return stream.respondWithFile('http2-file', {}, { statCheck: noop })
  if (path === '/file-missing')
    return stream.respondWithFile('missing', {}, { onError: () => (stream.respond({ ':status': 404 }), stream.end()) })
  if (path === '/file-large') return stream.respondWithFile('http2-file-large')
  if (path === '/additional') stream.additionalHeaders({ ':status': 103 })
  if (path === '/altsvc') (stream.session as http2.ServerHttp2Session).altsvc('h2=":1"', stream.id!)
  if (path === '/origin') (stream.session as http2.ServerHttp2Session).origin('https://example.test')
  if (path === '/timeout') return void stream.setTimeout(5, () => stream.close())
  if (path === '/hang') return
  if (path === '/push') {
    return stream.pushStream({ ':path': '/pushed' }, (error, pushed) => {
      pushed?.on('error', noop).respondWithFile('http2-file')
      stream.respond()
      stream.end()
    })
  }
  stream.respond()
  stream.end('ok')
}
const http2Paths: Record<string, (request: http2.ClientHttp2Stream, session: http2.ClientHttp2Session) => unknown> = {
  file: ended as any,
  'file-missing': ended as any,
  'file-large': ended as any,
  additional: ended as any,
  altsvc: ended as any,
  origin: ended as any,
  timeout: ended as any,
  push: ended as any,
  hang: (request) => {
    request.destroy()
    return waitForClose(request)
  },
}
const withSession = (
  name: string,
  run: (session: http2.ClientHttp2Session, server: http2.Http2Server) => unknown,
  options: http2.ServerOptions = {},
) => {
  let server: http2.Http2Server
  let session: http2.ClientHttp2Session
  scenarios[`http2-${name}`] = {
    async setup() {
      writeFileSync('http2-file', 'hello')
      writeFileSync('http2-file-large', 'x'.repeat(1_000_000))
      server = http2.createServer(options)
      server.on('stream', handler).on('sessionError', noop)
      session = http2.connect(`http://${host}:${await listen(server)}`)
      session.on('error', noop).on('stream', (stream) => stream.on('error', noop).resume())
      session.setMaxListeners(0)
      await nextEvent(session, 'connect')
    },
    run: () => run(session, server),
    teardown() {
      session.destroy()
      server.close()
    },
  }
}
for (const [path, run] of Object.entries(http2Paths)) {
  withSession(`shared-session-${path}`, (session) => run(session.request({ ':path': `/${path}` }).on('error', noop), session))
  withSession(`shared-session-${path}-signal-timeout`, (session) => {
    const request = session.request({ ':path': `/${path}` }, { signal: longLivedSignal }).on('error', noop)
    request.setTimeout(300_000, () => {})
    return run(request, session)
  })
}
withSession('large-file-client-cancel', async (session) => {
  const request = session.request({ ':path': '/file-large' }).on('error', noop)
  await nextEvent(request, 'response')
  request.close(http2.constants.NGHTTP2_CANCEL)
  await waitForClose(request)
})
withSession('request-priority', async (session) => {
  const request = session.request({ ':path': '/' })
  ;(request as any).priority?.({ weight: 1 })
  await ended(request as any)
})
withSession('request-invalid', (session) => ignoreError(() => session.request({ ':path': '/', connection: 'close' })))
withSession('request-queued', (session) => Promise.all([1, 2, 3].map(() => ended(session.request() as any))), {
  settings: { maxConcurrentStreams: 1 },
})
withSession(
  'request-queued-destroy',
  async (session) => {
    const requests = [1, 2, 3].map(() => session.request({ ':path': '/' }, { signal: longLivedSignal }).on('error', noop))
    requests[2].destroy()
    await Promise.all(requests.map((request) => ended(request as any)))
  },
  { settings: { maxConcurrentStreams: 1 } },
)
withSession('request-async-iterate-break', async (session) => {
  for await (const _ of session.request({ ':path': '/file-large' }).on('error', noop)) break
})
withSession('window-size', (session) => session.setLocalWindowSize(100_000))

const http2Connection = (name: string, use: (session: http2.ClientHttp2Session, server: any) => unknown, secure = false) =>
  withServer(
    `http2-connection-${name}`,
    () =>
      (secure ? http2.createSecureServer({ cert, key, allowHTTP1: true }) : http2.createServer())
        .on('stream', handler)
        .on('sessionError', noop),
    async (port, server) => {
      const session = http2.connect(`${secure ? 'https' : 'http'}://${host}:${port}`, { ca: cert }).on('error', noop)
      const closed = waitForClose(session)
      await use(session, server)
      session.destroy()
      await closed
    },
  )
for (const secure of [false, true]) {
  const suffix = secure ? '-secure' : ''
  http2Connection(`ping-pending${suffix}`, async (session) => (await nextEvent(session, 'connect'), session.ping(noop)), secure)
  http2Connection(`settings-pending${suffix}`, async (session) => (await nextEvent(session, 'connect'), session.settings({}, noop)), secure)
  http2Connection(`destroy-immediately${suffix}`, noop, secure)
  http2Connection(`request-destroy-immediately${suffix}`, (session) => void session.request().on('error', noop), secure)
  http2Connection(
    `goaway${suffix}`,
    async (session) => {
      await nextEvent(session, 'connect')
      session.goaway(1, 0, Buffer.from('a'))
    },
    secure,
  )
  http2Connection(
    `timeout-fires${suffix}`,
    async (session) => {
      session.setTimeout(5)
      await nextEvent(session, 'timeout')
    },
    secure,
  )
  http2Connection(
    `socket-destroy${suffix}`,
    async (session) => {
      await nextEvent(session, 'connect')
      const request = session.request({ ':path': '/hang' }, { signal: longLivedSignal }).on('error', noop)
      request.setTimeout(300_000)
      session.socket.destroy()
      await waitForClose(request)
    },
    secure,
  )
}
withServer(
  'http2-allow-http1',
  () => http2.createSecureServer({ cert, key, allowHTTP1: true }, (request, response) => void response.end('ok')),
  async (port) => {
    const request = https.get({ port, host, ca: cert, agent: false })
    await ended(await nextEvent(request, 'response'))
  },
)
withServer('http2-connect-refused-protocol', () => http2.createServer().on('sessionError', noop), raw('GET / HTTP/1.1\r\n\r\n'))
scenarios['http2-create-connection-duplex'] = {
  async run() {
    const [a, b] = (duplexPair as any)() as Duplex[]
    const server = http2.performServerHandshake(a)
    server.on('error', noop).on('stream', handler)
    const session = http2.connect('http://localhost', { createConnection: () => b })
    session.on('error', noop)
    const closed = Promise.all([waitForClose(session), waitForClose(server)])
    await ended(session.request() as any)
    session.destroy()
    server.destroy()
    await closed
  },
}
