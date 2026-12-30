import dgram from 'node:dgram'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net, { BlockList } from 'node:net'
import tls from 'node:tls'
import { cert, key } from '../src/certificate.ts'
import { callback, listen, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['tls-client-old-version']

export const scenarios: Record<string, Scenario> = {}
const host = '127.0.0.1'
const get = 'GET / HTTP/1.1\r\nhost: a\r\n\r\n'
const http2Preface = 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'

// The server and the agent are used by all cycles, so everything they keep per connection shows up.
const agent = new http.Agent({ keepAlive: true })
const withServer = (name: string, create: () => net.Server, run: (port: number) => unknown) => {
  let server: net.Server
  let port = 0
  scenarios[name] = {
    async setup() {
      server = create()
      port = await listen(server)
    },
    run: () => run(port),
    teardown: () => void server.close(),
  }
}

// Clients of a server that answers every request with fixed bytes
const responses: Record<string, string> = {
  garbage: 'garbage\r\n\r\n',
  truncated: 'HTTP/1.1 200 OK\r\ncontent-length: 100\r\n\r\nabc',
  'invalid-chunk': 'HTTP/1.1 200 OK\r\ntransfer-encoding: chunked\r\n\r\nzz\r\n',
  'large-header': `HTTP/1.1 200 OK\r\na: ${'x'.repeat(20_000)}\r\n\r\n`,
  'unexpected-upgrade': 'HTTP/1.1 101 X\r\nupgrade: x\r\nconnection: upgrade\r\n\r\nhi',
  'invalid-gzip': 'HTTP/1.1 200 OK\r\ncontent-encoding: gzip\r\ncontent-length: 5\r\n\r\nabcde',
  'redirect-refused': 'HTTP/1.1 302 X\r\nlocation: http://127.0.0.1:1/\r\ncontent-length: 0\r\n\r\n',
  'two-responses': 'HTTP/1.1 200 OK\r\ncontent-length: 0\r\n\r\nHTTP/1.1 200 OK\r\n\r\n',
  empty: '',
}
for (const [name, response] of Object.entries(responses)) {
  const create = () => net.createServer((socket) => socket.on('error', noop).once('data', () => socket.end(response)))
  withServer(`http-client-${name}`, create, async (port) => {
    const request = http.get({ host, port, agent }, (message) => message.on('error', noop).resume())
    await waitForClose(request.on('error', noop))
  })
  withServer(`fetch-${name}`, create, async (port) => {
    try {
      await (await fetch(`http://${host}:${port}`)).text()
    } catch {}
  })
}

// Raw clients of each kind of server
const servers: Record<string, () => net.Server> = {
  http: () => http.createServer((request, response) => response.end('ok')),
  'http-short-timeouts': () =>
    http.createServer({ requestTimeout: 20, headersTimeout: 20, connectionsCheckingInterval: 5 }, (request, response) =>
      response.end('ok'),
    ),
  https: () => https.createServer({ key, cert }, (request, response) => response.end('ok')),
  http2: () => http2.createServer((request, response) => response.end('ok')),
  'http2-secure': () => http2.createSecureServer({ key, cert }, (request, response) => response.end('ok')),
}
const inputs: Record<string, string> = {
  garbage: 'zz\r\n\r\n',
  'half-header': 'GET / HT',
  'half-body': 'POST / HTTP/1.1\r\nhost: a\r\ncontent-length: 10\r\n\r\nab',
  'large-header': `GET / HTTP/1.1\r\na: ${'x'.repeat(20_000)}\r\n\r\n`,
  pipelined: get.repeat(5),
  'pipelined-garbage': `${get}zz\r\n\r\n`,
  'two-lengths': 'POST / HTTP/1.1\r\nhost: a\r\ntransfer-encoding: chunked\r\ncontent-length: 1\r\n\r\n',
  'http2-preface': http2Preface,
  'http2-invalid-frame': `${http2Preface}${'\xff'.repeat(50)}`,
  'tls-client-hello-start': '\x16\x03\x01\x00',
}
for (const [serverName, create] of Object.entries(servers)) {
  for (const [inputName, input] of Object.entries(inputs)) {
    withServer(`${serverName}-server-${inputName}`, create, async (port) => {
      const socket = net.connect(port, host)
      socket.on('error', noop).resume().end(input)
      await waitForClose(socket)
    })
  }
  withServer(`${serverName}-server-reset`, create, async (port) => {
    const socket = net.connect(port, host).on('error', noop)
    await nextEvent(socket, 'connect')
    socket.write(get)
    socket.resetAndDestroy()
    await waitForClose(socket)
  })
}

// TLS handshakes that fail
const tlsClients: Record<string, tls.ConnectionOptions> = {
  'untrusted-certificate': {},
  'wrong-host-name': { ca: cert, servername: 'other' },
  'old-version': { minVersion: 'TLSv1.1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0', rejectUnauthorized: false },
  'no-common-protocol': { ALPNProtocols: ['zz'], rejectUnauthorized: false },
}
const tlsServer = () =>
  tls.createServer({ key, cert, ALPNProtocols: ['h2'] }, (socket) => socket.on('error', noop).end()).on('tlsClientError', noop)
for (const [name, options] of Object.entries(tlsClients)) {
  withServer(`tls-client-${name}`, tlsServer, (port) =>
    waitForClose(
      tls
        .connect({ host, port, ...options })
        .on('error', noop)
        .resume(),
    ),
  )
}
withServer(
  'tls-client-certificate-missing',
  () => tls.createServer({ key, cert, requestCert: true, rejectUnauthorized: true }).on('tlsClientError', noop),
  (port) => waitForClose(tls.connect({ host, port, rejectUnauthorized: false }).on('error', noop).resume()),
)
withServer(
  'tls-client-of-net-server',
  () => net.createServer((socket) => socket.on('error', noop).resume().end('x')),
  (port) => waitForClose(tls.connect({ host, port }).on('error', noop)),
)

// HTTP/2 clients of servers that don't speak HTTP/2
for (const [name, create] of Object.entries({ http: servers.http, https: servers.https })) {
  withServer(`http2-client-of-${name}-server`, create, async (port) => {
    const session = http2.connect(`${name}://${host}:${port}`, { rejectUnauthorized: false }).on('error', noop)
    session.request().on('error', noop).resume()
    await waitForClose(session)
  })
}

// Connections that are refused, blocked or time out
const blockList = new BlockList()
blockList.addAddress(host)
const lookup = (addresses: readonly string[]) => (hostname: string, options: any, done: any) =>
  done(
    null,
    addresses.map((address) => ({ address, family: net.isIP(address) })),
  )
const connections: Record<string, any> = {
  refused: { host, port: 1 },
  'missing-pipe': { path: '/missing.sock' },
  'blocked-address': { host, port: 1, blockList },
  'all-addresses-refused': { host: 'x', port: 1, lookup: lookup([host, '::1', '127.0.0.2']) },
  'lookup-error': { host: 'x', port: 1, lookup: (hostname: string, options: any, done: any) => done(new Error('stop')) },
}
for (const [name, options] of Object.entries(connections)) {
  scenarios[`net-connect-${name}`] = {
    async run() {
      const socket = net.connect(options).on('error', noop)
      socket.write('x', noop)
      await waitForClose(socket)
    },
  }
}
withServer(
  'net-server-max-connections',
  () => Object.assign(net.createServer(), { maxConnections: 0 }),
  (port) => waitForClose(net.connect(port, host).on('error', noop).resume()),
)
withServer(
  'net-server-block-list',
  () => net.createServer({ blockList }),
  (port) => waitForClose(net.connect(port, host).on('error', noop).resume()),
)
withServer(
  'net-server-port-in-use',
  () => net.createServer(),
  (port) => nextEvent(net.createServer().listen(port, host), 'error'),
)

scenarios['dgram-message-too-large'] = {
  async run() {
    const socket = dgram.createSocket('udp4')
    await callback((done) => socket.send(Buffer.alloc(70_000), 1, host, () => done(null)))
    socket.close()
  },
}
scenarios['dgram-close-during-lookup'] = {
  async run() {
    const socket = dgram.createSocket('udp4').on('error', noop)
    socket.connect(1, 'localhost')
    socket.close()
    await waitForClose(socket)
  },
}
