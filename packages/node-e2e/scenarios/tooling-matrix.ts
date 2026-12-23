import assert from 'node:assert'
import async_hooks, { AsyncLocalStorage } from 'node:async_hooks'
import child_process from 'node:child_process'
import { Console } from 'node:console'
import dgram from 'node:dgram'
import diagnostics from 'node:diagnostics_channel'
import dns from 'node:dns'
import events, { EventEmitter } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import inspector from 'node:inspector/promises'
import perf from 'node:perf_hooks'
import readline from 'node:readline'
import repl from 'node:repl'
import { PassThrough, Writable } from 'node:stream'
import { mock, run as runTests } from 'node:test'
import timersPromises from 'node:timers/promises'
import tty from 'node:tty'
import util from 'node:util'
import zlib from 'node:zlib'
import { callback, expectError, ignoreError, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']
export const nodeOnly = ['fs-file-handle-transfer', 'process-inspector-promises', 'test-run-reporter-spec', 'test-run-reporter-tap']

export const scenarios: Record<string, Scenario> = {}
const add = (group: string, runs: Record<string, () => unknown>, extra: Partial<Scenario> = {}) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { ...extra, run }
}
const a = assert as any
const fail = () => {
  throw new Error('stop')
}

add('assert', {
  ok: () => expectError(() => assert.ok(false)),
  equal: () => expectError(() => assert.strictEqual('a\nb', 'a\nc')),
  'deep-equal': () =>
    expectError(() => assert.deepStrictEqual({ a: [new Map([[1, new Set([{}])]])] }, { a: [new Map([[1, new Set([[]])]])] })),
  'deep-equal-loose': () => ignoreError(() => a.deepEqual(new Set(['1', {}]), new Set([1, {}]))),
  'deep-equal-circular': () => {
    const create = () => {
      const value: any = { a: 1 }
      value.self = value
      return value
    }
    assert.deepStrictEqual(create(), create())
  },
  partial: () => ignoreError(() => a.partialDeepStrictEqual({ a: 1, b: [1, 2] }, { b: [2] })),
  throws: () => assert.throws(fail, { message: 'stop' }),
  'throws-mismatch': () => expectError(() => assert.throws(fail, /other/)),
  rejects: () => assert.rejects(async () => fail(), Error),
  'does-not-reject': () => expectError(() => assert.doesNotReject(async () => fail())),
  match: () => expectError(() => assert.match('a', /b/)),
  'if-error': () => expectError(() => assert.ifError(new Error('stop'))),
  instance: () => a.Assert && new a.Assert({ diff: 'full' }).strictEqual(1, 1),
})

// Running test files from a long-lived process, like a watch mode or an editor would.
const testFile = `import { test, describe, mock } from 'node:test'
describe('a', () => { test('b', (t) => { t.mock.fn(); t.diagnostic('c') }); test('d', { skip: true }) })
test('fails', () => { throw new Error('stop') })
test('subtests', async (t) => { await t.test('e', { timeout: 10000 }, () => {}) })`
const drain = async (stream: any) => {
  for await (const _ of stream);
}
// Not available in Bun, which would fail to load the whole file with a static import.
const loadReporters = async (): Promise<any> => (await import('node:test/reporters')).default
const testRuns: Record<string, () => unknown> = {
  'isolated-process': () => drain(runTests({ files: [fs.realpathSync('tests/a.mjs')], signal: longLivedSignal } as any)),
  'missing-file': () => drain(runTests({ files: ['./missing.mjs'], signal: longLivedSignal } as any)),
  abort: async () => {
    const controller = new AbortController()
    const stream = runTests({ files: [fs.realpathSync('tests/a.mjs')], signal: controller.signal } as any)
    controller.abort()
    await drain(stream)
  },
  'reporter-spec': async () =>
    drain((runTests({ files: [fs.realpathSync('tests/a.mjs')] } as any) as any).compose(new (await loadReporters()).spec())),
  'reporter-tap': async () =>
    drain((runTests({ files: [fs.realpathSync('tests/a.mjs')] } as any) as any).compose((await loadReporters()).tap)),
}
add('test-run', testRuns, {
  setup() {
    fs.mkdirSync('tests', { recursive: true })
    fs.writeFileSync('tests/a.mjs', testFile)
  },
})
const m = mock as any
add('test-mock', {
  implementation: () => {
    const value = m.fn(noop)
    value.mock.mockImplementation(noop)
    value.mock.mockImplementationOnce(fail, 0)
    ignoreError(value)
    value.mock.resetCalls()
    value.mock.restore()
  },
  'property-restore': () => m.property?.({ a: 1 }, 'a', 2).mock.restore(),
  'setter-restore': () => m.setter({ set a(value: unknown) {} }, 'a').mock.restore(),
  'restore-all': () => {
    m.method({ a() {} }, 'a')
    m.restoreAll()
    m.reset()
  },
  'timers-promises': async () => {
    m.timers.enable()
    const waiting = Promise.all([timersPromises.setTimeout(10, 'a', { signal: longLivedSignal }), timersPromises.scheduler.wait(10)])
    m.timers.tick(10)
    await waiting
    m.timers.reset()
  },
  'timers-interval-iterator': async () => {
    m.timers.enable({ apis: ['setInterval'] })
    const iterator: any = timersPromises.setInterval(10, 'a', { signal: longLivedSignal })
    const next = iterator.next()
    m.timers.tick(10)
    await next
    await iterator.return()
    m.timers.reset()
  },
  'timers-abort-timeout': () => {
    m.timers.enable()
    AbortSignal.timeout(10).addEventListener('abort', noop)
    m.timers.runAll()
    m.timers.reset()
  },
  'timers-pending-reset': () => {
    m.timers.enable()
    setTimeout(noop, 10)
    setInterval(noop, 10)
    m.timers.reset()
  },
})

// Fake terminal: enables the tty code paths of readline and repl.
const terminal = () => Object.assign(new Writable({ write: (chunk, encoding, done) => done() }), { columns: 80, rows: 24, isTTY: true })
const sharedTerminal = terminal().setMaxListeners(0)
const typeKeys = async (keys: string[], create: (input: PassThrough) => readline.Interface) => {
  const input = new PassThrough()
  const instance = create(input)
  const closed = waitForClose(instance)
  for (const key of keys) input.write(key)
  await timersPromises.setImmediate()
  instance.close()
  await closed
}
const editing = ['hello world', '\x01', '\x05', '\x1b[D', '\x7f', '\x17', '\x19', '\x12', '\r', '\x1b[A', '\x1b[B', '\t']
add('terminal', {
  'readline-editing': () =>
    typeKeys(editing, (input) => readline.createInterface({ input, output: sharedTerminal as any, terminal: true })),
  'readline-completer': () =>
    typeKeys(['a', '\t', '\t'], (input) =>
      readline.createInterface({ input, output: sharedTerminal as any, terminal: true, completer: (line: string) => [['ab', 'ac'], line] }),
    ),
  'readline-completer-async': () =>
    typeKeys(['a', '\t', '\t'], (input) =>
      readline.createInterface({
        input,
        output: sharedTerminal as any,
        terminal: true,
        completer: (line: string, done: any) => process.nextTick(done, null, [['ab', 'ac'], line]),
      }),
    ),
  'readline-completer-pending': () =>
    typeKeys(['a', '\t'], (input) =>
      readline.createInterface({ input, output: sharedTerminal as any, terminal: true, completer: (line: any, done: any) => {} }),
    ),
  'readline-resize': () => {
    const instance = readline.createInterface({ input: new PassThrough(), output: sharedTerminal as any, terminal: true })
    sharedTerminal.emit('resize')
    instance.close()
  },
  'repl-editing': () =>
    typeKeys(['1 + 1', '\r', '.editor\r', 'a\r', '\x04'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: true })),
  'repl-completion': () =>
    typeKeys(['proc', '\t', '\t', 'ess.\t\t'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: true })),
  'repl-preview': () =>
    typeKeys(['1 + 1', '\x12', 'a', '\x1b'], (input) =>
      repl.start({ input, output: sharedTerminal as any, terminal: true, preview: true }),
    ),
  'repl-use-global': () =>
    typeKeys(['1\r'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: true, useGlobal: true })),
  'repl-commands': () =>
    typeKeys(['.help\r', '.clear\r', '.break\r'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: false })),
  'repl-await': () => typeKeys(['await 1\r'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: false })),
  'repl-await-pending': () =>
    typeKeys(['await new Promise(() => {})\r'], (input) => repl.start({ input, output: sharedTerminal as any, terminal: false })),
  'repl-domain-async-error': () =>
    typeKeys(['setImmediate(() => { throw new Error("stop") })\r'], (input) =>
      repl.start({ input, output: sharedTerminal as any, terminal: false }),
    ),
  'repl-history': async () => {
    const server = repl.start({ input: new PassThrough(), output: sharedTerminal as any, terminal: true })
    await ignoreError(() => callback((done) => server.setupHistory('repl-history', done)))
    server.close()
    await timersPromises.setTimeout(20)
  },
  'color-depth': () => (tty.WriteStream.prototype as any).getColorDepth.call({}, { TERM: 'xterm' }),
  'cursor-functions': () => {
    readline.cursorTo(sharedTerminal, 0, 0, noop)
    readline.moveCursor(sharedTerminal, 1, 1, noop)
    readline.clearLine(sharedTerminal, 0, noop)
    readline.clearScreenDown(sharedTerminal, noop)
  },
})
const silent = new PassThrough().resume().setMaxListeners(0)
add('console', {
  'shared-stream': () => {
    const instance = new Console({ stdout: silent, stderr: silent })
    instance.log('a')
    instance.table([{ a: 1 }])
    instance.dir({}, { depth: 0 })
    instance.trace('a')
    instance.assert(false, 'a')
  },
  'ended-stream': () => new Console({ stdout: new PassThrough().end() as any }).log('a'),
  'unique-count-labels': () => new Console({ stdout: silent }).count(`${Math.random()}`),
  timers: () => {
    const instance = new Console({ stdout: silent })
    instance.time('a')
    instance.timeLog('a')
    instance.timeEnd('a')
    instance.group()
    instance.groupEnd()
  },
})

// Performance entries of a server that runs for a long time.
let server: http.Server
let url = ''
const startServer = async () => {
  if (server) return
  server = http.createServer((request, response) => void response.end('ok'))
  url = `http://127.0.0.1:${await listen(server)}`
}
const get = async () => {
  const response = await nextEvent(http.get(url), 'response')
  await waitForClose(response.resume())
}
const observe = (types: string[], use: () => unknown) => async () => {
  const observer = new PerformanceObserver(noop)
  observer.observe({ entryTypes: types } as any)
  await use()
  observer.disconnect()
}
add(
  'perf',
  {
    'observe-http': observe(['http', 'net', 'dns'], get),
    'observe-resource': observe(['resource'], async () => (await fetch(url)).text()),
    'observe-gc': observe(['gc'], () => new Array(1000).fill({})),
    'observe-function': observe(['function'], () => perf.performance.timerify(() => 1)()),
    'observe-twice': () => {
      const observer = new PerformanceObserver(noop)
      observer.observe({ type: 'mark' })
      observer.observe({ type: 'measure' })
      performance.mark('a')
      performance.measure('b', 'a')
      observer.takeRecords()
      observer.disconnect()
      performance.clearMarks()
      performance.clearMeasures()
    },
    'observe-collected': () => new PerformanceObserver(noop).observe({ entryTypes: ['mark'] }),
    'mark-only': () => performance.mark('node-e2e-mark') && performance.clearMarks('node-e2e-mark'),
    'mark-timing': () => {
      performance.markResourceTiming?.(
        { startTime: 0, endTime: 0 } as any,
        'http://a',
        'fetch',
        globalThis as any,
        '' as any,
        {} as any,
        200 as any,
        '' as any,
      )
      performance.clearResourceTimings()
    },
    'recordable-histogram-add': () => perf.createHistogram().add(perf.createHistogram()),
    'histogram-percentiles': () => perf.monitorEventLoopDelay().percentiles,
    'timing-json': () => [performance.toJSON(), performance.nodeTiming.toJSON(), performance.getEntries()],
  },
  { setup: startServer },
)

// diagnostics_channel subscribers of the built-in modules
const httpChannels = [
  'http.client.request.start',
  'http.client.response.finish',
  'http.server.request.start',
  'http.server.response.finish',
  'net.client.socket',
  'net.server.socket',
]
const storage = new AsyncLocalStorage<any>()
add(
  'diagnostics',
  {
    'http-channels': async () => {
      for (const name of httpChannels) diagnostics.subscribe(name, noop)
      await get()
      for (const name of httpChannels) diagnostics.unsubscribe(name, noop)
    },
    'bounded-channel': () => {
      const channel = (diagnostics as any).boundedChannel?.('node-e2e-bounded')
      if (!channel) return
      const handlers = { start: noop, end: noop }
      channel.subscribe(handlers)
      channel.unsubscribe(handlers)
    },
    'store-new-per-cycle': () => {
      const own = new AsyncLocalStorage()
      const channel = diagnostics.channel('node-e2e-store')
      channel.bindStore(own)
      channel.runStores({}, noop)
      channel.unbindStore(own)
    },
    'subscriber-throws': () => {
      const channel = diagnostics.channel('node-e2e-throws')
      const listener = () => {}
      channel.subscribe(listener)
      channel.publish({})
      channel.unsubscribe(listener)
    },
    'context-http': () => storage.run({ large: new Array(100).fill(0) }, get),
    'context-fetch': () => storage.run({ large: new Array(100).fill(0) }, async () => (await fetch(url)).text()),
    'context-timer-unref': () => storage.run({}, () => clearInterval(setInterval(noop, 300_000).unref())),
    'context-event-listener': () =>
      storage.run({}, () => {
        const listener = async_hooks.AsyncResource.bind(() => {})
        process.on('SIGUSR2', listener)
        process.off('SIGUSR2', listener)
      }),
    'context-with-scope': () => {
      const scope = (storage as any).withScope?.({})
      scope?.[Symbol.dispose]()
    },
  },
  { setup: startServer },
)

add('process', {
  'exception-capture': () => (process as any).addUncaughtExceptionCaptureCallback && process.hasUncaughtExceptionCaptureCallback(),
  'warning-once-codes': () => util.deprecate(noop, 'message', 'NODE_E2E')(),
  'max-listeners-warning': () => {
    const emitter = new EventEmitter()
    for (let index = 0; index < 12; index++) emitter.on('a', noop)
  },
  'max-listeners-warning-target': () => {
    const target = new EventTarget()
    events.setMaxListeners(1, target)
    target.addEventListener('a', () => {})
    target.addEventListener('a', () => {})
  },
  'rejection-handled-later': async () => {
    const handler = () => {}
    process.on('rejectionHandled', handler)
    const rejected = Promise.reject(new Error('stop'))
    rejected.catch(noop)
    await timersPromises.setImmediate()
    process.off('rejectionHandled', handler)
  },
  'finalization-before-exit': () => (process as any).finalization?.registerBeforeExit({}, noop),
  'get-builtin-module': () => (process as any).getBuiltinModule('fs'),
  'ref-unref': () => {
    const timer = setTimeout(noop, 300_000)
    ;(process as any).unref?.(timer)
    ;(process as any).ref?.(timer)
    clearTimeout(timer)
  },
  'channel-less-send': () => process.send?.('a'),
  'exec-sync': () => child_process.execSync('true'),
  'stdin-iterate': () => ignoreError(() => process.stdin.unref?.()),
  'inspector-promises': async () => {
    const session = new inspector.Session()
    session.connect()
    await session.post('Runtime.evaluate', { expression: '1' })
    session.disconnect()
  },
  'inspector-profile': async () => {
    const session = new inspector.Session()
    session.connect()
    await session.post('Profiler.enable')
    await session.post('Profiler.start')
    await session.post('Profiler.stop')
    session.disconnect()
  },
  'inspector-console-message': async () => {
    // Messages can be kept for a debugger that connects later.
    new Console({ stdout: silent }).log({ a: 1 })
  },
  'node-test-util-inspect-proxy': () => util.inspect(new Proxy({}, {}), { showProxy: true, colors: true }),
  'parse-args': () =>
    util.parseArgs({
      args: ['--a=b', '-c', 'd'],
      options: { a: { type: 'string' }, c: { type: 'boolean', short: 'c' } },
      allowPositionals: true,
      tokens: true,
    }),
  'parse-env': () => util.parseEnv('A=b\nC="d"'),
})

// fs features that hold native resources
const f = fs as any
const watcherSetup = () => {
  fs.mkdirSync('watched-folder/sub', { recursive: true })
  fs.writeFileSync('watched-folder/a', 'a')
  fs.writeFileSync('data.txt', 'hello\nworld')
}
add(
  'fs',
  {
    'mkdtemp-disposable': async () => (await f.promises.mkdtempDisposable?.('disposable-'))?.remove(),
    'mkdtemp-disposable-sync': () => f.mkdtempDisposableSync?.('disposable-').remove(),
    'opendir-callback': async () => {
      const folder = await callback<fs.Dir>((done) => fs.opendir('watched-folder', done))
      await callback((done) => folder.read(done as any))
      await callback((done) => folder.close(done as any))
    },
    'opendir-unclosed-sync': () => {
      const folder = fs.opendirSync('watched-folder')
      while (folder.readSync());
      folder.closeSync()
    },
    'watch-recursive-changes': async () => {
      const watcher = fs.watch('watched-folder', { recursive: true })
      fs.mkdirSync('watched-folder/new/nested', { recursive: true })
      fs.writeFileSync('watched-folder/new/a', 'a')
      await timersPromises.setTimeout(5)
      fs.rmSync('watched-folder/new', { recursive: true })
      await timersPromises.setTimeout(5)
      const closed = waitForClose(watcher)
      watcher.close()
      await closed
    },
    'watch-unique-files': async () => {
      const file = `watched-folder/unique-${Math.random()}`
      fs.writeFileSync(file, 'a')
      const watcher = fs.watch(file).on('error', noop)
      fs.rmSync(file)
      await timersPromises.setTimeout(2)
      const closed = waitForClose(watcher)
      watcher.close()
      await closed
    },
    'watch-shared-recursive-changes': async () => {
      sharedWatcher ??= fs.watch('watched-folder', { recursive: true }, noop)
      const folder = `watched-folder/folder-${Math.random()}`
      fs.mkdirSync(folder)
      fs.writeFileSync(`${folder}/a`, 'a')
      await timersPromises.setTimeout(5)
      fs.rmSync(folder, { recursive: true })
      await timersPromises.setTimeout(5)
    },
    'watch-file-unique-missing': () => {
      const file = `missing-${Math.random()}`
      fs.watchFile(file, { interval: 5000 }, noop)
      fs.unwatchFile(file, noop)
    },
    'watch-file-two-listeners': () => {
      const listener = () => {}
      fs.watchFile('data.txt', noop)
      fs.watchFile('data.txt', listener)
      fs.unwatchFile('data.txt', listener)
      fs.unwatchFile('data.txt', noop)
    },
    'promises-watch-changes': async () => {
      const controller = new AbortController()
      const iterator: any = fs.promises.watch('watched-folder', { signal: controller.signal, recursive: true })
      const next = ignoreError(() => iterator.next())
      fs.writeFileSync('watched-folder/a', 'b')
      await next
      controller.abort()
      await ignoreError(() => iterator.next())
    },
    'glob-exclude': async () => {
      for await (const _ of f.promises.glob('**', { cwd: 'watched-folder', exclude: () => false, withFileTypes: true }));
    },
    'cp-filter-error': () => ignoreError(() => fs.promises.cp('watched-folder', 'copied', { recursive: true, filter: fail })),
    'cp-links-timestamps': () => fs.promises.cp('watched-folder', 'copied', { recursive: true, preserveTimestamps: true, force: true }),
    'cp-sync-filter': () => fs.cpSync('watched-folder', 'copied-sync', { recursive: true, filter: () => true }),
    'read-stream-range': () => fs.createReadStream('data.txt', { start: 1, end: 3, highWaterMark: 1 }).toArray(),
    'read-stream-custom-fs': async () => {
      const stream = fs.createReadStream('data.txt', { fs: { open: fs.open, read: fs.read, close: fs.close } } as any)
      await stream.toArray()
    },
    'read-stream-unread-open': async () => {
      const stream = fs.createReadStream('data.txt')
      await nextEvent(stream, 'open')
      await waitForClose(stream.destroy())
    },
    'utf8-stream': async () => {
      if (!f.Utf8Stream) return
      const stream = new f.Utf8Stream({ dest: 'utf8.txt', sync: false })
      await nextEvent(stream, 'ready')
      stream.write('a')
      const closed = waitForClose(stream)
      stream.end()
      await closed
    },
    'utf8-stream-destroy': async () => {
      if (!f.Utf8Stream) return
      const stream = new f.Utf8Stream({ dest: 'utf8.txt', sync: true }).on('error', noop)
      stream.write('a')
      stream.destroy()
      await timersPromises.setImmediate()
    },
    'utf8-stream-periodic-flush': async () => {
      if (!f.Utf8Stream) return
      const stream = new f.Utf8Stream({ dest: 'utf8.txt', sync: false, periodicFlush: 10_000 }).on('error', noop)
      await nextEvent(stream, 'ready')
      const closed = waitForClose(stream)
      stream.destroy()
      await closed
    },
    'file-handle-pull': async () => {
      const handle: any = await fs.promises.open('data.txt')
      const controller = new AbortController()
      await ignoreError(() => handle.readFile({ signal: controller.signal }))
      await handle[Symbol.asyncDispose]()
    },
    'file-handle-transfer': async () => {
      const handle: any = await fs.promises.open('data.txt')
      const { port1, port2 } = new MessageChannel()
      port1.postMessage(handle, [handle])
      port1.close()
      port2.close()
    },
    'write-file-iterable-signal': () =>
      fs.promises.writeFile(
        'iterable.txt',
        (async function* () {
          yield 'a'
        })(),
        { signal: longLivedSignal },
      ),
  },
  { setup: watcherSetup },
)
let sharedWatcher: fs.FSWatcher | undefined

const z = zlib as any
add('zip', {
  'archive-round-trip': async () => {
    if (!z.ZipEntry) return
    const entry = await z.ZipEntry.create('a.txt', Buffer.from('hello'))
    const chunks: Buffer[] = []
    for await (const chunk of z.createZipArchive([entry])) chunks.push(chunk)
    const archive = new z.ZipBuffer(Buffer.concat(chunks))
    for (const value of archive.values()) await value.content()
  },
  'archive-abandoned': async () => {
    if (!z.ZipEntry) return
    const entry = await z.ZipEntry.create('a.txt', Buffer.alloc(100_000))
    for await (const _ of z.createZipArchive([entry])) break
  },
  invalid: () => z.ZipBuffer && ignoreError(() => new z.ZipBuffer(Buffer.from('invalid'))),
})
add('zlib', {
  params: async () => {
    const stream = zlib.createDeflate()
    await callback((done) => stream.params(1, 0, done as () => void))
    stream.destroy()
    await waitForClose(stream)
  },
  dictionary: () => zlib.inflateSync(zlib.deflateSync('hello', { dictionary: Buffer.from('hello') }), { dictionary: Buffer.from('hello') }),
  'dictionary-missing': () => expectError(() => zlib.inflateSync(zlib.deflateSync('hello', { dictionary: Buffer.from('hello') }))),
  'zstd-dictionary': () =>
    z.zstdCompressSync && ignoreError(() => z.zstdCompressSync('hello', { dictionary: Buffer.from('hello'.repeat(50)) })),
  'invalid-options': () => expectError(() => zlib.createGzip({ level: 100 })),
  'brotli-params': () => zlib.brotliCompressSync('hello', { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1 } }),
  'brotli-invalid-params': () => expectError(() => zlib.createBrotliCompress({ params: { 9999: 1 } })),
  'write-destroy-while-busy': async () => {
    const stream = zlib.createGzip().on('error', noop)
    for (let index = 0; index < 5; index++) stream.write(Buffer.alloc(50_000), noop)
    setImmediate(() => stream.destroy())
    await waitForClose(stream)
  },
})

// Answers A queries, so resolve calls succeed.
let dnsServer: dgram.Socket
let resolver: dns.promises.Resolver
const dnsSetup = async () => {
  if (dnsServer) return
  dnsServer = dgram.createSocket('udp4')
  dnsServer.on('message', (query, remote) => {
    const answer = Buffer.concat([
      query.subarray(0, 12),
      query.subarray(12, query.indexOf(0, 12) + 5),
      Buffer.from('c00c000100010000003c00047f000001', 'hex'),
    ])
    answer.writeUInt16BE(0x8180, 2)
    answer.writeUInt16BE(1, 6)
    answer.writeUInt32BE(0, 8)
    dnsServer.send(answer, remote.port, remote.address)
  })
  await new Promise<void>((resolve) => dnsServer.bind(0, '127.0.0.1', resolve))
  resolver = new dns.promises.Resolver()
  resolver.setServers([`127.0.0.1:${dnsServer.address().port}`])
}
const socketScenario = (use: (socket: any) => unknown) => async () => {
  const socket = dgram.createSocket({ type: 'udp4', recvBufferSize: 10_000, sendBufferSize: 10_000 }).on('error', noop)
  await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve))
  await ignoreError(() => use(socket))
  const closed = waitForClose(socket)
  socket.close()
  await closed
}
add(
  'udp',
  {
    'dns-resolve': () => resolver.resolve4('example.test'),
    'dns-resolve-ttl': () => resolver.resolve4('example.test', { ttl: true }),
    'dns-resolve-unique-names': () => resolver.resolve4(`${Math.random()}.test`),
    'dns-new-resolver': async () => {
      const own = new dns.promises.Resolver({ tries: 1 })
      own.setServers(resolver.getServers())
      await own.resolve4('example.test')
    },
    'socket-options': socketScenario((socket) => {
      socket.setMulticastTTL(1)
      socket.setMulticastLoopback(true)
      socket.setMulticastInterface('127.0.0.1')
      socket.getSendQueueSize()
      socket.getSendQueueCount()
    }),
    'source-membership': socketScenario((socket) => {
      socket.addSourceSpecificMembership('127.0.0.1', '232.1.1.1', '127.0.0.1')
      socket.dropSourceSpecificMembership('127.0.0.1', '232.1.1.1', '127.0.0.1')
    }),
    'close-pending-send': socketScenario((socket) => {
      for (let index = 0; index < 5; index++) socket.send('a', 9, 'localhost', noop)
    }),
    'connect-close-pending': async () => {
      const socket = dgram.createSocket('udp4').on('error', noop)
      const closed = waitForClose(socket)
      socket.connect(9, '127.0.0.1')
      socket.close()
      await closed
    },
    'async-dispose': async () => {
      const socket: any = dgram.createSocket('udp4')
      await socket[Symbol.asyncDispose]()
    },
  },
  { setup: dnsSetup },
)
