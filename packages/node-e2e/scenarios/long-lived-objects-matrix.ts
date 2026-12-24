import crypto from 'node:crypto'
import dns from 'node:dns'
import http2 from 'node:http2'
import net from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { Writable } from 'node:stream'
import tls from 'node:tls'
import zlib from 'node:zlib'
import { cert, key } from '../src/certificate.ts'
import { listen, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// One object lives as long as the process and is configured again in every cycle.
export const scenarios: Record<string, Scenario> = {}

const configure = <T>(name: string, create: () => T, run: (object: T) => unknown, close?: (object: T) => void) => {
  let object: T
  scenarios[name] = {
    setup() {
      object = create()
    },
    run: () => run(object),
    teardown: () => close?.(object),
  }
}

// tls
const createTlsServer = () => tls.createServer({ key, cert })
// The measure counts functions. One function per context makes contexts that stay in memory visible.
const createContext = () => {
  const secureContext = tls.createSecureContext({ key, cert }) as any
  secureContext.context.onRelease = () => secureContext
  return secureContext
}
configure('tls-add-context', createTlsServer, (server) => server.addContext('a.example.com', createContext()))
configure('tls-add-context-wildcard', createTlsServer, (server) => server.addContext('*.example.com', createContext()))
configure('tls-add-context-case', createTlsServer, (server) => {
  server.addContext('a.example.com', createContext())
  server.addContext('A.example.com', createContext())
})
configure('tls-set-secure-context', createTlsServer, (server) => server.setSecureContext({ key, cert }))
configure('tls-ticket-keys', createTlsServer, (server) => {
  server.setTicketKeys(crypto.randomBytes(48))
  server.getTicketKeys()
})

// net
const createBlockList = () => new net.BlockList()
configure('block-list-check', createBlockList, (list) => {
  list.check('1.2.3.4')
  list.check('::1', 'ipv6')
})
configure('block-list-socket-address', createBlockList, (list) => list.check(new net.SocketAddress({ address: '1.2.3.4' })))

// dns
configure(
  'dns-resolver-set-servers',
  () => new dns.Resolver(),
  (resolver) => {
    resolver.setServers(['127.0.0.1', '127.0.0.2:54'])
    resolver.setLocalAddress('0.0.0.0')
    resolver.getServers()
  },
)
configure(
  'dns-set-servers',
  () => dns.getServers(),
  (servers) => dns.setServers(servers),
)

// sqlite
const createDatabase = () => {
  const database = new DatabaseSync(':memory:')
  database.exec('create table data (id integer primary key)')
  return database as any
}
const closeDatabase = (database: any) => database.close()
configure('sqlite-replace-function', createDatabase, (database) => database.function('one', () => 1), closeDatabase)
configure('sqlite-replace-aggregate', createDatabase, (database) => database.aggregate('sum2', { start: 0, step: () => 0 }), closeDatabase)
configure('sqlite-replace-authorizer', createDatabase, (database) => database.setAuthorizer?.(() => 0), closeDatabase)
configure(
  'sqlite-session-closed',
  createDatabase,
  (database) => {
    const session = database.createSession()
    session.changeset()
    session.close()
  },
  closeDatabase,
)

// zlib and streams
const closeZlib = (stream: any) => stream.close()
configure(
  'zlib-reset',
  () => zlib.createGzip() as any,
  (stream) => stream.reset(),
  closeZlib,
)
let level = 0
configure(
  'zlib-params',
  () => zlib.createGzip() as any,
  (stream) => new Promise<void>((resolve) => stream.params(1 + (level++ % 8), 0, () => resolve())),
  closeZlib,
)
configure(
  'writable-cork-uncork',
  () => new Writable({ write: (_chunk, _encoding, done) => done() }),
  async (stream) => {
    stream.cork()
    stream.write('a', noop)
    stream.uncork()
    await undefined
  },
)

// sockets and sessions
let server: net.Server
let socket: net.Socket
scenarios['socket-timeouts'] = {
  async setup() {
    server = net.createServer((peer) => peer.on('error', noop).resume())
    socket = net.connect(await listen(server), '127.0.0.1').on('error', noop)
  },
  run() {
    socket.setTimeout(1000, noop)
    socket.setTimeout(0, noop)
    socket.setKeepAlive(true, 1000)
    socket.setNoDelay()
  },
  async teardown() {
    socket.destroy()
    await waitForClose(socket)
    server.close()
  },
}

let http2Server: http2.Http2Server
let client: http2.ClientHttp2Session
let peer: http2.ServerHttp2Session
const http2Session = (run: () => unknown): Scenario => ({
  async setup() {
    http2Server = http2.createServer()
    const connected = new Promise<http2.ServerHttp2Session>((resolve) => http2Server.once('session', resolve))
    client = http2.connect(`http://127.0.0.1:${await listen(http2Server)}`)
    peer = await connected
  },
  run,
  async teardown() {
    client.destroy()
    await waitForClose(client)
    http2Server.close()
  },
})
scenarios['http2-settings'] = http2Session(
  () => new Promise<void>((resolve) => client.settings({ maxConcurrentStreams: 9 }, () => resolve())),
)
scenarios['http2-ping'] = http2Session(() => new Promise<void>((resolve) => client.ping(() => resolve())))
scenarios['http2-altsvc-origin'] = http2Session(async () => {
  peer.altsvc('h2=":8000"', 'https://example.com')
  peer.origin('https://example.com')
  await new Promise((resolve) => setImmediate(resolve))
})

// The client leaves while the server still waits for a callback.
let pendingServer: tls.Server
let port: number
const pending = (serverOptions: tls.TlsOptions, clientOptions: tls.ConnectionOptions = {}, event = ''): Scenario => ({
  async setup() {
    pendingServer = tls.createServer({ key, cert, ...serverOptions }).on('tlsClientError', noop)
    if (event) {
      pendingServer.on(event, noop)
    }
    port = await listen(pendingServer)
  },
  async run() {
    const accepted = new Promise<net.Socket>((resolve) => pendingServer.once('connection', resolve))
    const connection = tls.connect({ port, host: '127.0.0.1', rejectUnauthorized: false, ...clientOptions }).on('error', noop)
    const raw = await accepted
    setTimeout(() => connection.destroy(), 5)
    await Promise.all([waitForClose(connection), waitForClose(raw)])
  },
  teardown() {
    pendingServer.close()
  },
})
scenarios['tls-sni-callback-pending'] = pending({ SNICallback: noop }, { servername: 'a.example.com' })
scenarios['tls-sni-callback-error'] = pending(
  { SNICallback: (_name, done) => done(new Error('unknown name')) },
  { servername: 'a.example.com' },
)
scenarios['tls-alpn-callback-invalid'] = pending({ ALPNCallback: () => 'unknown' }, { ALPNProtocols: ['h2'] })
scenarios['tls-ocsp-pending'] = pending({}, { requestOCSP: true }, 'OCSPRequest')
scenarios['tls-new-session-pending'] = pending({ maxVersion: 'TLSv1.2' }, {}, 'newSession')
scenarios['tls-keylog'] = pending({}, {}, 'keylog')
scenarios['tls-psk-unknown-identity'] = pending(
  { ciphers: 'PSK', key: undefined, cert: undefined, pskCallback: () => null },
  {
    ciphers: 'PSK',
    checkServerIdentity: () => undefined,
    pskCallback: () => ({ psk: Buffer.alloc(16), identity: 'a' }),
  },
)
