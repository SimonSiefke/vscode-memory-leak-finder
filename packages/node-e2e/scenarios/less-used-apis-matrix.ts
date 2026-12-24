import { AsyncLocalStorage } from 'node:async_hooks'
import crypto from 'node:crypto'
import dgram from 'node:dgram'
import { channel } from 'node:diagnostics_channel'
import domain from 'node:domain'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import * as module from 'node:module'
import { fileURLToPath } from 'node:url'
import util from 'node:util'
import v8 from 'node:v8'
import vm from 'node:vm'
import zlib from 'node:zlib'
import { cert, key } from '../src/certificate.ts'
import { callback, ignoreError, listen, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['v8-serializer']

export const scenarios: Record<string, Scenario> = {}
const c = crypto as any
const f = fs as any
const d = dgram as any
const add = (name: string, run: () => unknown, extra: Partial<Scenario> = {}) => {
  scenarios[name] = { run, ...extra }
}
// Newer APIs are skipped where they don't exist yet.
const needs = (object: any, method: string): { skip: () => string | undefined } => ({
  skip: () => (typeof object[method] === 'function' ? undefined : `${method} is not supported`),
})

// crypto
const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })
const certificateOptions = (overrides = {}) => ({
  subject: [{ name: 'commonName', value: 'localhost' }],
  publicKey: pair.publicKey,
  serialNumber: 1n,
  notBefore: new Date(),
  notAfter: new Date(Date.now() + 1e9),
  signature: { key: pair.privateKey, digest: 'sha256' },
  ...overrides,
})
add('x509-generate-sync', () => c.generateX509CertificateSync(certificateOptions()), needs(c, 'generateX509CertificateSync'))
add('x509-generate', () => callback((done) => c.generateX509Certificate(certificateOptions(), done)), needs(c, 'generateX509Certificate'))
add(
  'x509-generate-invalid',
  () => ignoreError(() => c.generateX509CertificateSync(certificateOptions({ subject: [{ name: 'x', value: 'x' }] }))),
  needs(c, 'generateX509CertificateSync'),
)
add('x509-details', () => {
  const certificate = new crypto.X509Certificate(cert)
  for (const name of Object.getOwnPropertyNames(crypto.X509Certificate.prototype)) (certificate as any)[name]
  certificate.checkHost('localhost')
  certificate.checkIP('127.0.0.1')
  certificate.checkIssued(certificate)
  certificate.checkPrivateKey(crypto.createPrivateKey(key))
  certificate.verify(certificate.publicKey)
  certificate.toLegacyObject()
})
add('diffie-hellman-group', () => {
  const group = crypto.getDiffieHellman('modp5')
  group.generateKeys()
  group.getPrivateKey()
})
add('decipher-authentication-failure', async () => {
  const decipher = crypto.createDecipheriv('aes-128-gcm', Buffer.alloc(16), Buffer.alloc(12))
  decipher.setAuthTag(Buffer.alloc(16))
  decipher.update('abc')
  await ignoreError(() => decipher.final())
})
add('random-key-export', () => {
  crypto.generateKeySync('hmac', { length: 256 }).export()
  crypto.generateKeySync('aes', { length: 128 }).export({ format: 'jwk' })
})

// dgram
add(
  'dgram-bind-connect-sync',
  async () => {
    const server = d.createSocket('udp4')
    server.bindSync({ address: '127.0.0.1', port: 0 })
    const client = d.createSocket('udp4')
    client.connectSync(server.address().port, '127.0.0.1')
    const message = nextEvent(server, 'message')
    client.send('x')
    await message
    server.close()
    client.close()
    await waitForClose(client)
  },
  needs(dgram.Socket.prototype, 'bindSync'),
)
add(
  'dgram-bind-sync-error',
  async () => {
    const socket = d.createSocket('udp4')
    await ignoreError(() => socket.bindSync({ address: '9.9.9.9', port: 1 }))
    socket.close()
    await waitForClose(socket)
  },
  needs(dgram.Socket.prototype, 'bindSync'),
)

// fs
add(
  'fs-mkstemp',
  async () => {
    const { fd, path } = f.mkstempSync('temporary-')
    fs.closeSync(fd)
    fs.unlinkSync(path)
    const file = await f.promises.mkstemp('temporary-')
    await file.handle.close()
    fs.unlinkSync(file.path)
  },
  needs(f, 'mkstempSync'),
)
add('fs-mkstemp-error', () => ignoreError(() => f.promises.mkstemp('missing/temporary-')), needs(f, 'mkstempSync'))
add('fs-open-as-blob', async () => {
  fs.writeFileSync('blob', 'hello')
  const blob = await fs.openAsBlob('blob')
  await blob.text()
  for await (const _ of blob.stream()) break
})
add(
  'blob-text-stream',
  async () => {
    for await (const _ of (new Blob(['hello']) as any).textStream()) break
  },
  needs(Blob.prototype, 'textStream'),
)

// http
add(
  'event-source',
  async () => {
    const server = http.createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write('id: 1\ndata: x\n\n')
    })
    const port = await listen(server)
    const source = new (globalThis as any).EventSource(`http://127.0.0.1:${port}`)
    await new Promise((resolve) => (source.onmessage = resolve))
    source.close()
    server.closeAllConnections()
    server.close()
    await waitForClose(server)
  },
  needs(globalThis, 'EventSource'),
)
add('http-close-idle-connections', async () => {
  const server = http.createServer((request, response) => response.end('x'))
  const port = await listen(server)
  const agent = new http.Agent({ keepAlive: true })
  await waitForClose(http.get({ port, host: '127.0.0.1', agent }, (response) => response.resume()))
  server.closeIdleConnections()
  agent.destroy()
  server.close()
  await waitForClose(server)
})

// modules and source maps, with a new name for each script
let counter = 0
const sourceMap = Buffer.from(JSON.stringify({ version: 3, sources: ['a'], names: [], mappings: 'AAAA' })).toString('base64')
const scriptWithSourceMap = () => `throw new Error("${counter++}")\n//# sourceMappingURL=data:application/json;base64,${sourceMap}`
const withSourceMaps: Partial<Scenario> = {
  skip: needs(module, 'setSourceMapsSupport').skip,
  setup: () => (module as any).setSourceMapsSupport(true, { generatedCode: true, nodeModules: true }),
  teardown: () => (module as any).setSourceMapsSupport(false),
}
const readStack = (start: () => unknown) => {
  try {
    start()
  } catch (error) {
    void (error as Error).stack
  }
}
add('source-map-eval', () => readStack(() => (0, eval)(scriptWithSourceMap())), withSourceMaps)
add('source-map-function', () => readStack(() => new Function(scriptWithSourceMap())()), withSourceMaps)
add(
  'source-map-vm-script',
  () => readStack(() => new vm.Script(scriptWithSourceMap(), { filename: `script-${counter}.js` }).runInThisContext()),
  withSourceMaps,
)
add(
  'register-hooks-import',
  async () => {
    const hooks = (module as any).registerHooks({ load: (url: string, context: unknown, next: any) => next(url, context) })
    await ignoreError(() => import(`./missing-${counter++}.ts`))
    hooks.deregister()
  },
  needs(module, 'registerHooks'),
)

// diagnostics and async context
const store = new AsyncLocalStorage()
add(
  'diagnostics-channel-store-scope',
  () => {
    const scoped = channel('node-e2e-scope') as any
    scoped.bindStore(store)
    scoped.withStoreScope({})[Symbol.dispose]()
    scoped.unbindStore(store)
  },
  needs(channel('node-e2e-scope'), 'withStoreScope'),
)
add('diagnostics-channel-new-names', () => {
  const name = `node-e2e-${counter++}`
  channel(name).subscribe(noop)
  channel(name).unsubscribe(noop)
})
add('async-local-storage-disable', () => {
  const storage = new AsyncLocalStorage()
  storage.enterWith({})
  storage.disable()
})
add('domain-add-remove', () => {
  const current = domain.create()
  const emitter = new EventEmitter()
  current.add(emitter)
  current.run(noop)
  current.remove(emitter)
})

// v8 and util
add('v8-gc-profiler', () => {
  const profiler = new v8.GCProfiler()
  profiler.start()
  profiler.stop()
})
add('v8-serializer', () => {
  const serializer = new v8.DefaultSerializer()
  serializer.writeHeader()
  serializer.writeValue({ a: new Uint8Array(3) })
  const deserializer = new v8.DefaultDeserializer(serializer.releaseBuffer())
  deserializer.readHeader()
  deserializer.readValue()
})
add('v8-heap-snapshot-destroyed', () => void v8.getHeapSnapshot().destroy())
add('finalization-register', () => (process as any).finalization.register({}, noop), needs((process as any).finalization ?? {}, 'register'))
add('util-mime-type', () => new util.MIMEType('text/plain;charset=utf-8').params.set('a', 'b'))
add(
  'url-pattern',
  () => new (globalThis as any).URLPattern({ pathname: `/${counter++}/:id` }).test('http://a/b'),
  needs(globalThis, 'URLPattern'),
)

// zip archives
const z = zlib as any
add(
  'zip-file',
  async () => {
    const path = `${process.cwd()}/archive.zip`
    if (!fs.existsSync(path))
      fs.writeFileSync(path, Buffer.concat([...z.createZipArchiveSync([z.ZipEntry.createSync('a', Buffer.from('a'))])]))
    await (await z.ZipFile.open(path)).close()
  },
  needs(z, 'ZipFile'),
)
add('zip-file-invalid', () => ignoreError(() => z.ZipFile.open(fileURLToPath(import.meta.url))), needs(z, 'ZipFile'))

// parsers and logging
const load = (name: string, run: (exports: any) => unknown) => {
  let exports: any
  scenarios[name] = {
    async skip() {
      try {
        exports = await import(name === 'logger' ? 'node:logger' : `node:formats/${name}`)
      } catch {
        return `node:${name} is not supported`
      }
      return undefined
    },
    run: () => run(exports),
  }
}
load('jsonc', (jsonc) => jsonc.parse('{ /* a */ "a": [1, 2,] }'))
load('yaml', (yaml) => yaml.parse('a: &x [1, 2]\nb: *x\n'))
load('logger', (logger) => {
  const provider = new logger.EventProvider()
  provider.on('log', noop)
  logger.create(provider, { name: 'a' }).child({ b: 1 }).info('hello')
})
