import * as childProcess from 'node:child_process'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as http2 from 'node:http2'
import { Session } from 'node:inspector'
import * as net from 'node:net'
import { duplexPair, Readable } from 'node:stream'
import { setImmediate as nextTurn } from 'node:timers/promises'
import * as tls from 'node:tls'
import * as v8 from 'node:v8'
import * as vm from 'node:vm'
import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads'
import * as zlib from 'node:zlib'
import * as certificate from '../src/certificate.ts'
import { ignoreError, listen, nextEvent, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

// Unusual but possible uses of the APIs: arguments that change state while they are converted, callbacks that close the object that
// is calling them, objects that outlive their thread, and values that are valid JavaScript but not valid natively. Errors are fine.
// The process must survive, so a failed assertion or a segmentation fault is reported as a failure.

const size = 1024 * 1024

const collectGarbage = (): void => (globalThis as any).gc?.()

const createResizable = () => {
  const arrayBuffer = new ArrayBuffer(size, { maxByteLength: size })
  const buffer: any = Buffer.from(arrayBuffer)
  const shrink = (value: number) => ({
    valueOf() {
      arrayBuffer.resize(0)
      return value
    },
  })
  return { arrayBuffer, buffer, shrink }
}

const resizeInArgument = (method: string, getArgs: (shrink: (value: number) => unknown) => readonly unknown[]): Scenario => ({
  run() {
    const { buffer, shrink } = createResizable()
    return ignoreError(() => buffer[method](...getArgs(shrink)))
  },
})

const encodings = ['ascii', 'base64', 'base64url', 'hex', 'latin1', 'ucs2', 'utf8']

const deserialize = (release: (arrayBuffer: any, deserializer: any) => void): Scenario => ({
  run() {
    const arrayBuffer = new ArrayBuffer(size, { maxByteLength: size })
    new Uint8Array(arrayBuffer).set(v8.serialize([1, 'a']))
    const deserializer = new v8.Deserializer(new Uint8Array(arrayBuffer))
    release(arrayBuffer, deserializer)
    collectGarbage()
    return ignoreError(() => {
      deserializer.readHeader()
      deserializer.readValue()
    })
  },
})

const disconnectInside = (event: string, start: (session: any) => void): Scenario => ({
  run() {
    const session: any = new Session()
    session.connect()
    session.on(event, () => session.disconnect())
    start(session)
    session.disconnect()
  },
})

const disconnectInCallback = (method: string): Scenario => ({
  run() {
    const session: any = new Session()
    session.connect()
    session.post(method, () => session.disconnect())
    session.disconnect()
  },
})

const startWorker = async (code: string): Promise<Worker> => {
  const worker = new Worker(code, { eval: true, stdout: true, stderr: true })
  worker.on('error', noop)
  await nextEvent(worker, 'online')
  return worker
}

// The worker is terminated at a different time in every cycle.
const terminate = (code: string): Scenario => {
  let cycle = 0
  return {
    async run() {
      const worker = await startWorker(code)
      await new Promise((resolve) => setTimeout(resolve, (cycle++ * 7) % 40))
      await worker.terminate()
    },
  }
}

// Every operation is stopped at a random point by the timeout of a vm context.
const interrupt = (operation: () => unknown): Scenario => ({
  // Modules that are loaded lazily must not be interrupted, they would stay incomplete.
  setup: async () => void (await operation()),
  run() {
    for (let timeout = 1; timeout < 4; timeout++) {
      try {
        vm.runInNewContext('for (;;) operation()', { operation }, { timeout })
      } catch {}
    }
  },
})

const inVm = (code: string): Scenario => ({
  run: () => ignoreError(() => vm.runInNewContext(code, globalThis)),
})

const compile = (params: any, options: any = {}): Scenario => ({
  run: () => ignoreError(() => vm.compileFunction('return 1', params, options)),
})

const spawnWithStdio = (fd: number): Scenario => ({
  async run() {
    await ignoreError(() => childProcess.spawn(process.execPath, ['-v'], { stdio: ['ignore', 'ignore', fd] }).on('error', noop))
    await ignoreError(() => childProcess.spawnSync(process.execPath, ['-v'], { stdio: ['ignore', 'ignore', fd] }))
  },
})

// Deterministic, so that a crash can be reproduced.
const corrupt = (data: Buffer, use: (data: Buffer) => unknown): Scenario => {
  let offset = 0
  return {
    async run() {
      for (let index = 0; index < 50; index++) {
        const copy = Buffer.from(data)
        copy[offset % copy.length] ^= 1 << (Math.floor(offset / copy.length) % 8)
        offset++
        await ignoreError(() => use(copy))
      }
    },
  }
}

const closeZlibInCallback = (create: () => any): Scenario => ({
  async run() {
    const stream = create()
    stream.on('error', noop)
    stream.on('data', () => {
      stream.close()
      collectGarbage()
    })
    stream.write(Buffer.alloc(100_000, 'ab'))
    stream.flush(noop)
    await nextEvent(stream, 'close')
  },
})

let database: any

const withDatabase = (use: (database: any) => void): Scenario => ({
  async skip() {
    return process.getBuiltinModule('node:sqlite') ? undefined : 'node:sqlite is not available'
  },
  run() {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as any
    database = new DatabaseSync(':memory:')
    database.exec('create table t(a integer primary key, b); insert into t values(1, 2), (3, 4)')
    return ignoreError(() => use(database))
  },
})

const close = () => {
  try {
    database.close()
  } catch {}
  return 1
}

const createContexts = (code: string) => {
  for (let i = 0; i < 10; i++) vm.runInNewContext(code)
}

// The inspector is only told in a later task that a context was garbage collected.
const useCollectedContexts = (code: string, use: (session: any, contextIds: readonly number[]) => void): Scenario => ({
  async run() {
    const session: any = new Session()
    session.connect()
    const contextIds: number[] = []
    session.on('Runtime.executionContextCreated', ({ params }: any) => contextIds.push(params.context.id))
    session.post('Runtime.enable')
    contextIds.length = 0
    createContexts(code)
    await nextTurn()
    collectGarbage()
    use(session, contextIds)
    session.disconnect()
    await nextTurn()
  },
})

const evaluateNested = (depth: number, params: Readonly<Record<string, unknown>>): Scenario => ({
  run() {
    const session: any = new Session()
    session.connect()
    const expression = `(() => { const root = {}; let object = root; for (let i = 0; i < ${depth}; i++) object = object.a = {}; return root })()`
    session.post('Runtime.evaluate', { expression, ...params }, noop)
    session.disconnect()
  },
})

// The progress is reported while V8 iterates over the heap.
const snapshotWithProgress = (method: string): Scenario => ({
  async run() {
    const session: any = new Session()
    session.connect()
    session.on('HeapProfiler.reportHeapSnapshotProgress', noop)
    await new Promise((resolve) => session.post(method, { reportProgress: true }, resolve))
    await nextTurn()
    session.disconnect()
  },
})

const syntheticModule = (exportNames: any): Scenario => ({
  skip: () => ((vm as any).SyntheticModule ? undefined : 'vm modules are not enabled'),
  run: () => ignoreError(() => new (vm as any).SyntheticModule(exportNames, noop)),
})

export const scenarios: Record<string, Scenario> = {
  'buffer-fill-resize': resizeInArgument('fill', (shrink) => [shrink(1)]),
  'buffer-copy-resize': resizeInArgument('copy', (shrink) => [Buffer.alloc(size), 0, shrink(8)]),
  'buffer-to-string-resize': resizeInArgument('toString', (shrink) => ['latin1', shrink(0)]),
  'buffer-write-int-resize': resizeInArgument('writeUInt32LE', (shrink) => [shrink(1), size - 4]),
  ...Object.fromEntries(
    encodings.flatMap((encoding) => [
      [`buffer-${encoding}-slice-resize`, resizeInArgument(`${encoding}Slice`, (shrink) => [0, shrink(size)])],
      [`buffer-${encoding}-write-resize`, resizeInArgument(`${encoding}Write`, (shrink) => ['abcd', shrink(size - 8)])],
    ]),
  ),
  'deserializer-resize': deserialize((arrayBuffer) => arrayBuffer.resize(0)),
  'deserializer-transfer': deserialize((arrayBuffer) => structuredClone(arrayBuffer, { transfer: [arrayBuffer] })),
  'deserializer-replace-buffer': deserialize((arrayBuffer, deserializer) => {
    deserializer.buffer = undefined
  }),
  'deserializer-corrupt': corrupt(
    v8.serialize({ a: [1, 'é'], b: new Map([[1, 2]]), c: Buffer.from('abc'), d: new Date(0), e: /a/g, f: 10n ** 30n, g: new Error('a') }),
    (data) => v8.deserialize(data),
  ),
  'cached-data-corrupt': corrupt(new vm.Script('function f() { return 1 }; f()').createCachedData(), (cachedData) =>
    new vm.Script('function f() { return 1 }; f()', { cachedData }).runInThisContext(),
  ),
  'private-key-corrupt': corrupt(
    crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey.export({ type: 'pkcs8', format: 'der' }),
    (key) => crypto.sign('sha256', 'a', crypto.createPrivateKey({ key, type: 'pkcs8', format: 'der' })),
  ),
  'certificate-corrupt': corrupt(Buffer.from(new crypto.X509Certificate(certificate.cert).raw), (data) => {
    const parsed = new crypto.X509Certificate(data)
    parsed.toLegacyObject()
    parsed.verify(parsed.publicKey)
  }),
  'zstd-corrupt': corrupt(zlib.zstdCompressSync(Buffer.alloc(10_000, 'abc')), (data) => zlib.zstdDecompressSync(data)),
  'brotli-corrupt': corrupt(zlib.brotliCompressSync(Buffer.alloc(10_000, 'abc')), (data) => zlib.brotliDecompressSync(data)),
  'gzip-corrupt': corrupt(zlib.gzipSync(Buffer.alloc(10_000, 'abc')), (data) => zlib.gunzipSync(data)),
  'inspector-disconnect-context-created': disconnectInside('Runtime.executionContextCreated', (session) => session.post('Runtime.enable')),
  'inspector-disconnect-console': disconnectInside('Runtime.consoleAPICalled', (session) => {
    session.post('Runtime.enable')
    console.log('message')
  }),
  'inspector-disconnect-script-parsed': disconnectInside('Debugger.scriptParsed', (session) => session.post('Debugger.enable')),
  'inspector-disconnect-snapshot-chunk': disconnectInside('HeapProfiler.addHeapSnapshotChunk', (session) =>
    session.post('HeapProfiler.takeHeapSnapshot'),
  ),
  'inspector-disconnect-runtime-enable': disconnectInCallback('Runtime.enable'),
  'inspector-disconnect-tracing': disconnectInCallback('NodeTracing.getCategories'),
  'inspector-disconnect-unknown-method': disconnectInCallback('Unknown.method'),
  'inspector-disconnect-evaluate': {
    run() {
      const session: any = new Session()
      session.connect()
      ;(globalThis as any).disconnectSession = () => session.disconnect()
      session.post('Runtime.evaluate', { expression: 'disconnectSession()' }, noop)
    },
  },
  'inspector-collected-context-evaluate': useCollectedContexts('1', (session, contextIds) => {
    for (const contextId of contextIds) session.post('Runtime.evaluate', { expression: '1', contextId }, noop)
  }),
  'inspector-collected-context-call-function': useCollectedContexts('1', (session, contextIds) => {
    for (const executionContextId of contextIds) {
      session.post('Runtime.callFunctionOn', { functionDeclaration: 'function() {}', executionContextId }, noop)
    }
  }),
  'inspector-collected-context-binding': useCollectedContexts('1', (session) => session.post('Runtime.addBinding', { name: 'a' }, noop)),
  'inspector-collected-context-console': useCollectedContexts('console.log(1)', () => {
    const session: any = new Session()
    session.connect()
    session.post('Runtime.enable', noop)
    session.disconnect()
  }),
  'inspector-collected-context-breakpoint': useCollectedContexts('function f() {}', (session) => {
    session.post('Debugger.enable', noop)
    session.post('Debugger.setBreakpointByUrl', { urlRegex: '.*', lineNumber: 0 }, noop)
  }),
  'inspector-snapshot-progress': snapshotWithProgress('HeapProfiler.takeHeapSnapshot'),
  'inspector-tracking-snapshot-progress': snapshotWithProgress('HeapProfiler.stopTrackingHeapObjects'),
  'inspector-evaluate-nested-value': evaluateNested(350, { returnByValue: true }),
  'inspector-evaluate-nested-deep': evaluateNested(200, { serializationOptions: { serialization: 'deep' } }),
  'vm-synthetic-module-holes': syntheticModule(new Array(2)),
  'vm-synthetic-module-changing-names': syntheticModule(
    Object.defineProperty(['a'], 0, { get: ((count) => () => (count++ ? 1 : 'a'))(0), enumerable: true }),
  ),
  // With --expose-gc, smaller stacks fail in a different place, while V8 installs the gc function.
  'worker-small-stack': {
    async run() {
      const worker = new Worker('', { eval: true, resourceLimits: { stackSizeMb: 0.2 } })
      worker.on('error', noop)
      await new Promise((resolve) => worker.on('exit', resolve))
    },
  },
  'worker-heap-snapshot-read-after-exit': {
    async run() {
      const worker = await startWorker('setInterval(() => {}, 1000)')
      const stream = await worker.getHeapSnapshot()
      await worker.terminate()
      for await (const chunk of stream) void chunk
    },
  },
  'worker-heap-snapshot-destroy-after-exit': {
    async run() {
      const worker = await startWorker('setInterval(() => {}, 1000)')
      const stream = await worker.getHeapSnapshot()
      await worker.terminate()
      stream.destroy()
    },
  },
  'worker-terminate-nested-heap-snapshot': terminate(`
    const { Worker } = require('worker_threads')
    const worker = new Worker('setInterval(() => {}, 1)', { eval: true })
    const next = () => worker.getHeapSnapshot().then(() => setImmediate(next), () => {})
    worker.on('online', next)`),
  'worker-terminate-web-crypto-keys': terminate(`
    const next = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']).then(next)
    for (let i = 0; i < 8; i++) next()`),
  'worker-terminate-web-crypto-encrypt': terminate(`
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']).then((key) => {
      const next = () => crypto.subtle.encrypt({ name: 'AES-GCM', iv: new Uint8Array(12) }, key, new Uint8Array(100000)).then(next)
      for (let i = 0; i < 8; i++) next()
    })`),
  'worker-terminate-key-pair-pem': terminate(`
    const { generateKeyPair } = require('crypto')
    const next = () => generateKeyPair('ec', {
      namedCurve: 'P-256',
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    }, next)
    for (let i = 0; i < 8; i++) next()`),
  'worker-terminate-heap-snapshot': terminate(`
    const next = () => require('v8').getHeapSnapshot().on('end', next).resume()
    next()`),
  'worker-terminate-inspector': terminate(`
    const session = new (require('inspector').Session)()
    session.connect()
    session.post('Profiler.enable')
    const next = () => session.post('Profiler.start', () => session.post('Profiler.stop', () => setImmediate(next)))
    next()`),
  'worker-terminate-vm-modules': terminate(`
    const next = () => import('data:text/javascript,await 1;export default ' + Math.random()).then(next)
    for (let i = 0; i < 4; i++) next()`),
  'worker-terminate-message-ports': terminate(`
    const { MessageChannel } = require('worker_threads')
    const { port1, port2 } = new MessageChannel()
    port1.on('message', (message) => port1.postMessage(message))
    port2.on('message', () => {
      const { port1 } = new MessageChannel()
      port2.postMessage({ port1 }, [port1])
    })
    for (let i = 0; i < 20; i++) port2.postMessage(i)`),
  'worker-exit-in-structured-clone': terminate('structuredClone({ get a() { process.exit() } })'),
  'worker-exit-in-async-hook': terminate(
    "require('async_hooks').createHook({ init() { process.exit() } }).enable(); setTimeout(() => {}, 1)",
  ),
  'worker-exit-in-sqlite-function': terminate(`
    const database = new (require('node:sqlite').DatabaseSync)(':memory:')
    database.function('f', () => process.exit())
    database.prepare('select f()').all()`),
  'vm-global-dom-exception': inVm('typeof DOMException'),
  'vm-global-properties': inVm('Object.getOwnPropertyDescriptors(globalThis)'),
  'vm-proxy-sandbox': {
    run() {
      const fail = () => {
        throw new Error('trap')
      }
      const sandbox = new Proxy(
        {},
        { get: fail, has: fail, ownKeys: fail, defineProperty: fail, getOwnPropertyDescriptor: fail, set: fail },
      )
      return ignoreError(() => vm.runInNewContext('var a = 1; Object.keys(globalThis)', sandbox))
    },
  },
  'vm-compile-function-empty-param': compile(['']),
  'vm-compile-function-param-list': compile(['a, b']),
  'vm-compile-function-rest-param': compile(['...a']),
  'vm-compile-function-null-extension': compile([], { contextExtensions: [null] }),
  'vm-compile-function-proxy-extension': compile([], { contextExtensions: [new Proxy({}, {})] }),
  'vm-interrupt-crypto': interrupt(() => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })),
  'vm-interrupt-web-crypto': interrupt(() => crypto.webcrypto.subtle.digest('SHA-256', new Uint8Array(9)).catch(noop)),
  'vm-interrupt-fs': interrupt(() => fs.readdirSync('/', { withFileTypes: true })),
  'vm-interrupt-structured-clone': interrupt(() => structuredClone({ a: [1, new Map([[1, 2]]), new Error('a')] })),
  'vm-interrupt-spawn': interrupt(() => childProcess.spawnSync(process.execPath, ['--unknown-flag'])),
  'vm-interrupt-report': interrupt(() => process.report.getReport()),
  'vm-interrupt-url': interrupt(() => new URL('http://a/é?b#c')),
  'vm-interrupt-message-port': interrupt(() => {
    const { port1, port2 } = new MessageChannel()
    port1.postMessage({ a: 1 })
    receiveMessageOnPort(port2)
    port1.close()
  }),
  'spawn-stdio-large-fd': spawnWithStdio(2 ** 31),
  'spawn-stdio-fraction-fd': spawnWithStdio(1.5),
  'spawn-stdio-nan-fd': spawnWithStdio(NaN),
  'tls-write-after-wrap': {
    async run() {
      const server = tls.createServer(certificate, (socket) => socket.on('error', noop).resume())
      const outer = tls.connect({ port: await listen(server), host: '127.0.0.1', rejectUnauthorized: false })
      await nextEvent(outer, 'secureConnect')
      const inner = tls.connect({ socket: outer, rejectUnauthorized: false }).on('error', noop)
      outer.on('error', noop).write('a'.repeat(100_000))
      await nextTurn()
      inner.destroy()
      outer.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
  },
  'tls-destroy-duplex-while-reading': {
    async run() {
      const [left, right] = duplexPair()
      const server = new tls.TLSSocket(left, { ...certificate, isServer: true }).on('error', noop)
      const client = tls.connect({ socket: right, rejectUnauthorized: false }).on('error', noop)
      left.on('error', noop)
      right.on('error', noop)
      client.write('a'.repeat(100_000))
      await nextEvent(server, 'data')
      left.destroy()
      collectGarbage()
      client.destroy()
    },
  },
  'http2-destroy-in-stream': {
    async run() {
      const server = http2.createServer()
      server.on('session', (session) => session.on('error', noop))
      server.on('stream', (stream: http2.ServerHttp2Stream) => {
        stream.on('error', noop)
        stream.respond()
        stream.write('a'.repeat(100_000))
        stream.session?.destroy()
        collectGarbage()
      })
      const client = http2.connect(`http://127.0.0.1:${await listen(server)}`).on('error', noop)
      client.request().on('error', noop).resume()
      await nextEvent(client, 'close')
      await new Promise((resolve) => server.close(resolve))
    },
  },
  'net-onread-resize': {
    async run() {
      const server = net.createServer((socket) => socket.on('error', noop).end('abcdef'))
      const port = await listen(server)
      const socket = net.connect({
        port,
        host: '127.0.0.1',
        onread: {
          buffer: () => new Uint8Array(new ArrayBuffer(8, { maxByteLength: 8 })),
          callback(length: number, buffer: any) {
            buffer.buffer.resize(0)
            return true
          },
        },
      } as any)
      socket.on('error', noop).resume()
      await nextEvent(socket, 'close')
      await new Promise((resolve) => server.close(resolve))
    },
  },
  'zlib-close-gzip-in-data': closeZlibInCallback(() => zlib.createGzip()),
  'zlib-close-brotli-in-data': closeZlibInCallback(() => zlib.createBrotliCompress()),
  'zlib-close-zstd-in-data': closeZlibInCallback(() => zlib.createZstdCompress()),
  'random-fill-detach': {
    async run() {
      const buffer = new Uint8Array(size)
      const done = new Promise((resolve) => crypto.randomFill(buffer, resolve))
      structuredClone(buffer.buffer, { transfer: [buffer.buffer] })
      collectGarbage()
      await done
    },
  },
  'heap-snapshot-after-blob-read': {
    async run() {
      await fs.promises.writeFile('blob', 'abc')
      const blob = await fs.openAsBlob('blob')
      await blob.text()
      await nextTurn()
      collectGarbage()
      Readable.from(v8.getHeapSnapshot()).resume()
    },
  },
  'sqlite-close-in-function': withDatabase((database) => {
    database.function('f', close)
    database.prepare('select f() from t').all()
  }),
  'sqlite-close-in-aggregate': withDatabase((database) => {
    database.aggregate('g', { start: 0, step: close, result: close })
    database.prepare('select g(b) from t').get()
  }),
  'sqlite-close-while-iterating': withDatabase((database) => {
    const iterator = database.prepare('select * from t').iterate()
    iterator.next()
    database.close()
    iterator.next()
  }),
  'sqlite-close-in-parameter': withDatabase((database) => {
    database.prepare('insert into t values(:a, :b)').run({
      get a() {
        return close()
      },
      b: 1,
    })
  }),
}
