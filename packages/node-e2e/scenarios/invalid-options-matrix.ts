import cp from 'node:child_process'
import crypto from 'node:crypto'
import dgram from 'node:dgram'
import dns from 'node:dns'
import { EventEmitter, on } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { createHistogram, monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks'
import readline from 'node:readline'
import stream, { PassThrough } from 'node:stream'
import tls from 'node:tls'
import vm from 'node:vm'
import { MessageChannel, Worker } from 'node:worker_threads'
import zlib from 'node:zlib'
import { longLivedSignal as signal, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Each call throws because of a bad option. Nothing created before that may stay open or attached to long-lived objects.
const input = new PassThrough().setMaxListeners(0)
const emitter = new EventEmitter().setMaxListeners(0)
const local = { host: '127.0.0.1', port: 1 }
const command = process.execPath
const throws = (): never => {
  throw new Error('stop')
}
const request = (options: any) => http.request({ ...local, signal, ...options })
const connect = (options: any) => net.connect({ ...local, ...options })
const tlsConnect = (options: any) => tls.connect({ ...local, ...options })
const spawn = (options: any) => cp.spawn(command, ['--version'], { signal, ...options })
const worker = (options: any) => new Worker('1', { eval: true, ...options })
const lines = (options: any) => readline.createInterface({ input, ...options })

const calls: Record<string, () => any> = {
  'net-connect-port': () => connect({ port: 99999 }),
  'net-connect-local-address': () => connect({ localAddress: 'x' }),
  'net-connect-local-port': () => connect({ localPort: 'x' }),
  'net-connect-family': () => connect({ host: 'localhost', family: 9 }),
  'net-connect-hints': () => connect({ host: 'localhost', hints: 12345 }),
  'net-connect-lookup': () => connect({ host: 'localhost', lookup: 1 }),
  'net-connect-lookup-throws': () => connect({ host: 'localhost', lookup: throws }),
  'net-connect-path': () => net.connect({ path: 1 as any }),
  'net-connect-timeout': () => connect({ timeout: 'x' }),
  'net-connect-signal': () => connect({ signal: {} }),
  'net-listen-port': () => net.createServer().listen({ port: 99999 }),
  'net-listen-path': () => net.createServer().listen({ path: 1 as any }),
  'net-listen-signal': () => net.createServer().listen({ port: 0, signal: {} as any }),
  'tls-connect-port': () => tlsConnect({ port: 99999 }),
  'tls-connect-servername': () => tlsConnect({ servername: 1 }),
  'tls-connect-alpn': () => tlsConnect({ ALPNProtocols: 1 }),
  'tls-connect-min-dh-size': () => tlsConnect({ minDHSize: 'x' }),
  'tls-connect-certificate': () => tlsConnect({ cert: 'x' }),
  'tls-connect-session': () => tlsConnect({ session: 1 }),
  'tls-socket-secure-context': () => new tls.TLSSocket(null as any, { secureContext: {} as any }),
  'tls-socket-sni-callback': () => new tls.TLSSocket(new PassThrough() as any, { isServer: true, SNICallback: 1 as any }),
  'tls-secure-context-key': () => tls.createSecureContext({ key: 'x' }),
  'tls-secure-context-ciphers': () => tls.createSecureContext({ ciphers: 'x' }),
  'tls-server-handshake-timeout': () => tls.createServer({ handshakeTimeout: 'x' as any }),
  'dgram-signal': () => dgram.createSocket({ type: 'udp4', signal: {} as any }),
  'dgram-lookup': () => dgram.createSocket({ type: 'udp4', lookup: 1 as any }),
  'http-method': () => request({ method: 'a b' }),
  'http-path': () => request({ path: 'a b' }),
  'http-header-name': () => request({ headers: { 'a b': '1' } }),
  'http-header-value': () => request({ headers: { a: '\u{1F600}' } }),
  'http-port': () => request({ port: 99999 }),
  'http-lookup': () => request({ lookup: 1 }),
  'http-timeout': () => request({ timeout: 'x' }),
  'http-create-connection-throws': () => request({ createConnection: throws }),
  'http-server-options': () => http.createServer({ headersTimeout: 'x' as any }),
  'https-server-key': () => https.createServer({ key: 'x' }),
  'http2-connect-protocol': () => http2.connect('ftp://127.0.0.1:1'),
  'http2-connect-settings': () => http2.connect('http://127.0.0.1:1', { settings: { maxFrameSize: 1 } }),
  'http2-connect-create-connection-throws': () => http2.connect('http://127.0.0.1:1', { createConnection: throws }),
  'http2-server-settings': () => http2.createServer({ settings: 1 as any }),
  'spawn-signal': () => spawn({ signal: {} }),
  'spawn-timeout': () => spawn({ timeout: 'x' }),
  'spawn-serialization': () => spawn({ serialization: 'x' }),
  'spawn-stdio': () => spawn({ stdio: ['pipe', 'pipe', 'pipe', 'x'] }),
  'spawn-two-ipc-channels': () => spawn({ stdio: ['pipe', 'ipc', 'ipc'] }),
  'spawn-uid': () => spawn({ uid: 'x' }),
  'exec-file-max-buffer': () => cp.execFile(command, { signal, maxBuffer: 'x' as any }),
  'worker-data-not-cloneable': () => worker({ workerData: noop }),
  'worker-exec-argv': () => worker({ execArgv: ['--not-an-option'] }),
  'worker-transfer-list': () => worker({ transferList: [1] }),
  'worker-resource-limits': () => worker({ resourceLimits: 1 }),
  'worker-stdin': () => worker({ stdin: true, workerData: noop }),
  'message-port-not-cloneable': () => {
    const { port1 } = new MessageChannel()
    try {
      port1.postMessage(noop)
    } finally {
      port1.close()
    }
  },
  'fs-watch-listener': () => fs.watch('.', { signal }, 1 as any),
  'fs-watch-listener-recursive': () => fs.watch('.', { signal, recursive: true }, 1 as any),
  'fs-watch-signal': () => fs.watch('.', { signal: {} as any }),
  'fs-watch-missing': () => fs.watch('missing', { signal }),
  'fs-watch-missing-recursive': () => fs.watch('missing', { signal, recursive: true }),
  'fs-read-stream-start': () => fs.createReadStream(command, { signal, start: 'x' as any }),
  'fs-read-stream-range': () => fs.createReadStream(command, { signal, start: 5, end: 1 }),
  'fs-read-stream-encoding': () => fs.createReadStream(command, { signal, encoding: 'x' as any }),
  'fs-write-stream-high-water-mark': () => fs.createWriteStream('stream', { signal, highWaterMark: -1 }),
  'fs-opendir-buffer-size': () => fs.opendirSync('.', { bufferSize: -1 }),
  'readline-history-size': () => lines({ historySize: 'x' }),
  'readline-completer': () => lines({ completer: 1 }),
  'readline-tab-size': () => lines({ tabSize: 'x' }),
  'readline-signal': () => lines({ signal: {} }),
  'stream-readable-high-water-mark': () => new stream.Readable({ signal, highWaterMark: -1 }),
  'stream-duplex-high-water-mark': () => new stream.Duplex({ signal, writableHighWaterMark: -1 }),
  'stream-pipeline-stage': () => (stream as any).pipeline(new PassThrough(), 1, noop),
  'stream-compose': () => (stream as any).compose(new PassThrough(), 1),
  'stream-finished-signal': () => stream.finished(input, { signal: {} as any }, noop),
  'events-on-signal': () => on(emitter, 'x', { signal: {} as any }),
  'events-on-close': () => on(emitter, 'x', { signal, close: 1 as any }),
  'zlib-level': () => zlib.createGzip({ level: 99 }),
  'zlib-dictionary': () => zlib.createDeflate({ dictionary: 1 as any }),
  'zlib-brotli-parameter': () => zlib.createBrotliCompress({ params: { 9999: 1 } }),
  'zlib-zstd-parameter': () => (zlib as any).createZstdCompress({ params: { 9999: 1 } }),
  'crypto-hash': () => crypto.createHash('x'),
  'crypto-cipher-iv': () => crypto.createCipheriv('aes-256-cbc', Buffer.alloc(32), Buffer.alloc(3)),
  'crypto-cipher-tag-length': () => crypto.createCipheriv('aes-256-gcm', Buffer.alloc(32), Buffer.alloc(12), { authTagLength: 99 } as any),
  'crypto-ecdh-secret': () => {
    const ecdh = crypto.createECDH('prime256v1')
    ecdh.generateKeys()
    ecdh.computeSecret(Buffer.alloc(65))
  },
  'crypto-private-key': () => crypto.createPrivateKey({ key: Buffer.alloc(9), format: 'der', type: 'pkcs8' }),
  'crypto-certificate': () => new crypto.X509Certificate(Buffer.alloc(9)),
  'dns-resolver-timeout': () => new dns.Resolver({ timeout: 'x' as any }),
  'dns-resolver-servers': () => new dns.Resolver().setServers(['x']),
  'perf-event-loop-delay': () => monitorEventLoopDelay({ resolution: 0 }),
  'perf-histogram': () => createHistogram({ lowest: 0 }),
  'perf-observer': () => new PerformanceObserver(noop).observe({} as any),
  'vm-create-context': () => vm.createContext({}, { microtaskMode: 'x' as any }),
  'vm-cached-data': () => new vm.Script('1', { cachedData: 1 as any }),
  'abort-signal-any': () => AbortSignal.any([signal, 1 as any]),
  'readable-stream-start-throws': () => new ReadableStream({ start: throws }),
  'transform-stream-start-throws': () => new TransformStream({ start: throws }),
}

export const scenarios: Record<string, Scenario> = Object.fromEntries(
  Object.entries(calls).map(([name, call]) => [
    name,
    {
      async run() {
        try {
          // Some versions report the problem later instead of throwing.
          const result = call()
          result.on?.('error', noop)
          result.return?.()
          result.close?.()
          result.destroy?.()
        } catch {}
      },
    },
  ]),
)
