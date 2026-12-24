import buffer from 'node:buffer'
import { writeFileSync } from 'node:fs'
import inspector from 'node:inspector'
import module, { createRequire } from 'node:module'
import os from 'node:os'
import { join } from 'node:path'
import perf from 'node:perf_hooks'
import readline from 'node:readline'
import readlinePromises from 'node:readline/promises'
import repl from 'node:repl'
import { PassThrough } from 'node:stream'
import { mock } from 'node:test'
import trace_events from 'node:trace_events'
import url from 'node:url'
import util from 'node:util'
import v8 from 'node:v8'
import vm from 'node:vm'
import { expectError, ignoreError, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['message-channel-close', 'util-transferable-long-lived-signal', 'util-transferable-signal', 'v8-promise-hooks']

export const scenarios: Record<string, Scenario> = {}
const add = (group: string, runs: Record<string, () => unknown>, setup?: () => void) => {
  for (const [name, run] of Object.entries(runs)) scenarios[`${group}-${name}`] = { ...(setup && { setup }), run }
}
const u = util as any

add('util', {
  'aborted-collected-resource': () => void util.aborted(longLivedSignal, {}),
  callbackify: () => new Promise((resolve) => util.callbackify(async () => 1)(resolve)),
  promisify: () => util.promisify(setImmediate)(),
  deprecate: () => util.deprecate(noop, 'message', 'DEP')(),
  'deprecate-unique-code': () => util.deprecate(noop, 'message', `DEP-${Math.random()}`),
  debuglog: () => util.debuglog(`section-${Math.random()}`).enabled,
  inspect: () =>
    util.inspect({ a: [new Map([[1, 2]]), new Set([1]), new Error('a'), new Proxy({}, {}), noop, Promise.resolve()] }, { depth: 9 }),
  'inspect-circular': () => {
    const value: any = {}
    value.self = value
    util.inspect(value)
  },
  format: () => util.format('%s %d %j %o', 'a', 1, {}, {}),
  'is-deep-strict-equal': () => util.isDeepStrictEqual({ a: new Map([[{}, 1]]) }, { a: new Map([[{}, 1]]) }),
  'parse-args': () => util.parseArgs({ args: ['--a', 'b'], options: { a: { type: 'string' } }, tokens: true }),
  'parse-env': () => util.parseEnv('A=b'),
  'style-text': () => util.styleText(['red', 'bold'], 'a'),
  'strip-vt': () => util.stripVTControlCharacters('\u001b[31ma'),
  'mime-type': () => new util.MIMEType('text/plain; charset=utf-8').toString(),
  'get-call-sites': () => u.getCallSites?.(),
  'system-error-map': () => util.getSystemErrorName(-2),
  'transferable-signal': () => {
    const controller = util.transferableAbortController()
    structuredClone(controller.signal, { transfer: [controller.signal as any] })
  },
  'transferable-long-lived-signal': () => util.transferableAbortSignal(longLivedSignal),
  diff: () => u.diff?.('abc', 'abd'),
})
for (const encoding of [
  'utf-8',
  'utf-16le',
  'utf-16be',
  'latin1',
  'windows-1252',
  'shift_jis',
  'gbk',
  'euc-kr',
  'big5',
  'iso-8859-2',
  'koi8-r',
]) {
  scenarios[`text-decoder-${encoding}`] = {
    run() {
      const decoder = new TextDecoder(encoding)
      decoder.decode(new Uint8Array([65, 66]), { stream: true })
      decoder.decode()
    },
  }
}
for (const encoding of ['utf8', 'hex', 'base64', 'base64url', 'latin1', 'ascii', 'utf16le'] as const) {
  scenarios[`buffer-${encoding}`] = { run: () => Buffer.from(Buffer.from('hello').toString(encoding), encoding) }
}
add('buffer', {
  alloc: () => [Buffer.alloc(100_000), Buffer.allocUnsafe(100), Buffer.allocUnsafeSlow(100_000)],
  transcode: () => buffer.transcode(Buffer.from('a'), 'utf8', 'utf16le'),
  'external-string': () => Buffer.alloc(2_000_000, 'a').toString('latin1'),
  concat: () => Buffer.concat([Buffer.from('a'), Buffer.from('b')]),
  'object-url': () => URL.revokeObjectURL(URL.createObjectURL(new Blob(['a']))),
  'object-url-fetch': async () => {
    const value = URL.createObjectURL(new Blob(['a']))
    await (await fetch(value)).text()
    URL.revokeObjectURL(value)
  },
  'blob-slice': () => new Blob(['hello']).slice(1, 2).text(),
  'blob-clone': () => structuredClone(new Blob(['a'])),
  'blob-stream-unread': () => new Blob(['a']).stream(),
  'blob-nested': () => new Blob([new Blob(['a']), new Blob(['b'])]).arrayBuffer(),
  file: () => new File(['a'], 'a.txt').text(),
  atob: () => atob(btoa('a')),
})
const values: Record<string, () => unknown> = {
  map: () => new Map([[1, 2]]),
  error: () => new Error('a', { cause: 1 }),
  date: () => new Date(),
  regexp: () => /a/g,
  bigint: () => 1n,
  buffer: () => new Uint8Array(10),
  'shared-buffer': () => new SharedArrayBuffer(10),
  'dom-exception': () => new DOMException('a', 'AbortError'),
  circular: () => {
    const value: any = {}
    value.self = value
    return value
  },
}
for (const [name, create] of Object.entries(values)) {
  scenarios[`structured-clone-${name}`] = { run: () => structuredClone(create()) }
  scenarios[`v8-serialize-${name}`] = { run: () => ignoreError(() => v8.deserialize(v8.serialize(create()))) }
}
add('structured-clone', {
  uncloneable: () => expectError(() => structuredClone(noop)),
  'transfer-buffer': () => {
    const value = new ArrayBuffer(10)
    structuredClone(value, { transfer: [value] })
  },
  'transfer-port': () => {
    const { port1, port2 } = new MessageChannel()
    structuredClone(port1, { transfer: [port1] }).close()
    port2.close()
  },
})
add('message-channel', {
  close: () => {
    const { port1, port2 } = new MessageChannel()
    const closed = new Promise((resolve) => (port2 as any).once('close', resolve))
    port1.close()
    return closed
  },
  unused: () => new MessageChannel(),
  'listener-close': async () => {
    const { port1, port2 } = new MessageChannel()
    const message = new Promise((resolve) => port2.addEventListener('message', resolve, { once: true }))
    port2.start()
    port1.postMessage('a')
    await message
    port1.close()
  },
  'close-one-side-pending': () => {
    const { port1, port2 } = new MessageChannel()
    port1.postMessage(new Uint8Array(1000))
    port2.close()
  },
})

add('v8', {
  'heap-statistics': () => [v8.getHeapStatistics(), v8.getHeapSpaceStatistics(), v8.getHeapCodeStatistics()],
  'gc-profiler': () => {
    const profiler = new v8.GCProfiler()
    profiler.start()
    profiler.stop()
  },
  'startup-snapshot-flags': () => v8.startupSnapshot.isBuildingSnapshot(),
  'promise-hooks': async () => {
    const stop = v8.promiseHooks.createHook({ init: noop, settled: noop } as any)
    await Promise.resolve()
    ;(stop as any)()
  },
  'heap-snapshot-stream': async () => {
    const stream = v8.getHeapSnapshot()
    stream.destroy()
    await waitForClose(stream)
  },
  'query-objects': () => (v8 as any).queryObjects?.(EventTarget, { format: 'count' }),
})

add('perf', {
  'mark-measure': () => {
    performance.mark('a', { detail: {} })
    performance.measure('b', 'a')
    performance.clearMarks('a')
    performance.clearMeasures('b')
  },
  'observer-disconnect': () => {
    const observer = new PerformanceObserver(noop)
    observer.observe({ entryTypes: ['mark', 'gc', 'function', 'http', 'net', 'dns', 'resource'] })
    observer.disconnect()
  },
  'observer-buffered': async () => {
    await new Promise<void>((resolve) => {
      const observer = new PerformanceObserver(() => {
        observer.disconnect()
        resolve()
      })
      performance.mark('buffered')
      observer.observe({ type: 'mark', buffered: true })
      performance.mark('buffered')
    })
    performance.clearMarks()
  },
  timerify: () => performance.timerify(() => {})(),
  'timerify-histogram': () => performance.timerify(noop, { histogram: perf.createHistogram() })(),
  'event-loop-delay': () => {
    const histogram = perf.monitorEventLoopDelay()
    histogram.enable()
    histogram.disable()
  },
  'event-loop-delay-enabled': () => perf.monitorEventLoopDelay().enable(),
  'event-loop-utilization': () => performance.eventLoopUtilization(performance.eventLoopUtilization()),
  histogram: () => {
    const histogram = perf.createHistogram()
    histogram.record(1)
    structuredClone(histogram)
  },
})

add('inspector', {
  connect: () => {
    const session = new inspector.Session()
    session.connect()
    session.disconnect()
  },
  evaluate: async () => {
    const session = new inspector.Session()
    session.connect()
    await new Promise((resolve) => session.post('Runtime.evaluate', { expression: '1' }, resolve))
    session.disconnect()
  },
  'runtime-enable': () => {
    const session = new inspector.Session()
    session.connect()
    session.post('Runtime.enable')
    session.disconnect()
  },
  'pending-post-disconnect': () => {
    const session = new inspector.Session()
    session.connect()
    session.post('Runtime.evaluate', { expression: 'new Promise(() => {})', awaitPromise: true }, noop)
    session.disconnect()
  },
})
add('trace-events', {
  'enable-disable': () => {
    const tracing = trace_events.createTracing({ categories: ['node.async_hooks'] })
    tracing.enable()
    tracing.disable()
  },
  create: () => trace_events.createTracing({ categories: ['v8'] }),
})

add('vm', {
  context: () => vm.createContext({}),
  'context-options': () => vm.createContext({}, { microtaskMode: 'afterEvaluate', codeGeneration: { strings: false } }),
  'context-timer-closure': () => vm.runInNewContext('clear(set(() => {}, 1e5))', { set: setTimeout, clear: clearTimeout }),
  'context-promise': () => vm.runInNewContext('Promise.resolve(1)'),
  'context-pending-promise': () => void vm.runInNewContext('new Promise(() => {})'),
  'context-error': () => expectError(() => vm.runInNewContext('throw new Error("stop")')),
  'context-syntax-error': () => expectError(() => vm.runInNewContext('{')),
  'context-timeout': () => expectError(() => vm.runInNewContext('for (;;);', {}, { timeout: 5 })),
  'context-interrupt': () => vm.runInNewContext('1', {}, { breakOnSigint: true }),
  script: () => new vm.Script('1').runInThisContext(),
  'script-unique-source': () => new vm.Script(`${Math.random()}`).runInThisContext(),
  'script-cached-data': () => {
    const script = new vm.Script('function a() {}')
    new vm.Script('function a() {}', { cachedData: script.createCachedData() })
  },
  'script-dynamic-import': async () => {
    const script = new vm.Script('import("node:fs")', { importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER })
    await script.runInThisContext()
  },
  'compile-function': () => vm.compileFunction('return a', ['a'])(1),
  'compile-function-dynamic-import': () =>
    vm.compileFunction('return import("node:fs")', [], { importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER })(),
  'measure-memory': () => (vm as any).measureMemory?.({ mode: 'summary', execution: 'eager' }),
  'is-context': () => vm.isContext(vm.createContext()),
})

const cjs = join(process.cwd(), 'cjs')
const require = createRequire(join(process.cwd(), 'index.cjs'))
add(
  'module',
  {
    'require-cached': () => require('./cjs/a.cjs'),
    'require-builtin': () => require('node:fs'),
    'require-missing': () => expectError(() => require('./missing.cjs')),
    'require-missing-unique': () => expectError(() => require(`./missing-${Math.random()}.cjs`)),
    'require-throwing': () => expectError(() => require('./cjs/throws.cjs')),
    'require-syntax-error': () => expectError(() => require('./cjs/invalid.cjs')),
    'require-json-delete': () => {
      const file = require.resolve('./cjs/data.json')
      require(file)
      delete require.cache[file]
    },
    'require-delete-main-children': () => {
      const file = require.resolve('./cjs/a.cjs')
      require(file)
      delete require.cache[file]
    },
    'require-delete-and-children': () => {
      const file = require.resolve('./cjs/parent.cjs')
      const parent = require(file)
      parent.children.length = 0
      delete require.cache[file]
    },
    'import-cached': () => import(url.pathToFileURL(join(cjs, 'a.mjs')).href),
    'import-builtin': () => import('node:fs'),
    'import-missing': () => expectError(() => import('./missing.mjs' as string)),
    'import-throwing': () => expectError(() => import(url.pathToFileURL(join(cjs, 'throws.mjs')).href)),
    'import-syntax-error': () => expectError(() => import(url.pathToFileURL(join(cjs, 'invalid.mjs')).href)),
    'create-require': () => createRequire(import.meta.url),
    'find-package-json': () => ignoreError(() => (module as any).findPackageJSON?.('..', import.meta.url)),
    'strip-types': () => (module as any).stripTypeScriptTypes?.('const a: number = 1'),
    'register-hooks': () =>
      (module as any).registerHooks?.({ resolve: (specifier: any, context: any, next: any) => next(specifier, context) }).deregister(),
    'source-map': () => new module.SourceMap({ version: 3, sources: ['a'], names: [], mappings: 'AAAA', file: 'a' } as any).findEntry(0, 0),
  },
  () => {
    const write = (name: string, content: string) => writeFileSync(join(cjs, name), content)
    ignoreError(() => {})
    require('node:fs').mkdirSync(cjs, { recursive: true })
    write('a.cjs', 'module.exports = {}')
    write('parent.cjs', 'require("./child.cjs"); module.exports = module')
    write('child.cjs', '')
    write('throws.cjs', 'throw new Error("stop")')
    write('invalid.cjs', '{')
    write('data.json', '{}')
    write('a.mjs', 'export default 1')
    write('throws.mjs', 'throw new Error("stop")')
    write('invalid.mjs', '{')
  },
)

const input = new PassThrough().setMaxListeners(0)
const output = new PassThrough().setMaxListeners(0).resume()
add('readline', {
  close: () => readline.createInterface({ input: new PassThrough() }).close(),
  'long-lived-close': () => readline.createInterface({ input, output }).close(),
  'long-lived-terminal-close': () => readline.createInterface({ input, output, terminal: true }).close(),
  'long-lived-signal-close': () => readline.createInterface({ input, output, signal: longLivedSignal }).close(),
  'long-lived-iterator-return': async () => {
    const value = readline.createInterface({ input, output, signal: longLivedSignal })
    await (value[Symbol.asyncIterator]() as any).return()
    value.close()
  },
  'question-signal': async () => {
    const own = new PassThrough()
    const value = readlinePromises.createInterface({ input: own, output, signal: longLivedSignal })
    const answer = value.question('?', { signal: longLivedSignal })
    own.write('a\n')
    await answer
    value.close()
  },
  'question-abort': async () => {
    const controller = new AbortController()
    const value = readlinePromises.createInterface({ input: new PassThrough(), output })
    const answer = expectError(() => value.question('?', { signal: controller.signal }))
    controller.abort()
    await answer
    value.close()
  },
  'question-pending-close': () => {
    const value = readlinePromises.createInterface({ input: new PassThrough(), output, signal: longLivedSignal })
    void value.question('?', { signal: longLivedSignal }).catch(noop)
    value.close()
  },
  'question-callback-pending-close': () => {
    const value = readline.createInterface({ input: new PassThrough(), output })
    value.question('?', { signal: longLivedSignal }, noop)
    value.close()
  },
  'question-ctrl-c': async () => {
    const own = new PassThrough()
    const value = readlinePromises.createInterface({ input: own, output, terminal: true })
    const answer = expectError(() => value.question('?', { signal: longLivedSignal }))
    own.write('\x03')
    await answer
  },
  'input-end': () => {
    const own = new PassThrough()
    const value = readline.createInterface({ input: own, signal: longLivedSignal })
    own.end('a\nb')
    return waitForClose(value)
  },
  'emit-keypress-events': () => readline.emitKeypressEvents(input),
  'promises-readline': () => new readlinePromises.Readline(output).clearLine(0).commit(),
})
add('repl', {
  close: async () => {
    const server = repl.start({ input: new PassThrough(), output })
    const exit = nextEvent(server, 'exit')
    server.close()
    await exit
  },
  'evaluate-global': async () => {
    const own = new PassThrough()
    const server = repl.start({ input: own, output, useGlobal: true, terminal: false })
    own.end('1 + 1\n')
    await nextEvent(server, 'exit')
  },
  'evaluate-error': async () => {
    const own = new PassThrough()
    const server = repl.start({ input: own, output, terminal: false })
    own.end('throw new Error("stop")\n')
    await nextEvent(server, 'exit')
  },
  'long-lived-input': async () => {
    const server = repl.start({ input, output, terminal: false })
    const exit = nextEvent(server, 'exit')
    server.close()
    await exit
  },
})

const sqlite = await import('node:sqlite').catch(() => undefined)
const databases: Record<string, (database: any) => unknown> = {
  'open-close': noop,
  exec: (database) => database.exec('CREATE TABLE t (a)'),
  'exec-error': (database) => expectError(() => database.exec('invalid')),
  prepare: (database) => database.prepare('SELECT 1').get(),
  'prepare-many': (database) => Array.from({ length: 10 }, (_, index) => database.prepare(`SELECT ${index}`).all()),
  'iterate-break': (database) => {
    for (const _ of database.prepare('SELECT 1 UNION SELECT 2').iterate()) break
  },
  'user-function': (database) => {
    database.function('f', () => 1)
    database.prepare('SELECT f()').get()
  },
  'user-function-error': (database) => {
    database.function('f', () => {
      throw new Error('stop')
    })
    return expectError(() => database.prepare('SELECT f()').get())
  },
  aggregate: (database) => {
    database.aggregate?.('g', { start: 0, step: (a: number, b: any) => a + b })
    database.prepare('SELECT g(1)').get()
  },
  'aggregate-start-function': (database) => {
    database.aggregate?.('g', { start: () => [], step: (a: any[], b: any) => (a.push(b), a), result: (a: any[]) => a.length })
    database.prepare('SELECT g(1)').get()
  },
  session: (database) => {
    database.exec('CREATE TABLE t (a PRIMARY KEY)')
    const session = database.createSession()
    database.exec('INSERT INTO t VALUES (1)')
    session.changeset()
    session.close()
  },
  'session-unclosed': (database) => database.createSession(),
  authorizer: (database) => database.setAuthorizer?.(() => 0),
  'tag-store': (database) => {
    const store = database.createTagStore?.()
    if (store) store.get`SELECT ${1}`
  },
  backup: (database) => (sqlite as any).backup?.(database, 'backup.db'),
}
for (const [name, run] of Object.entries(databases)) {
  scenarios[`sqlite-${name}`] = {
    skip: () => (sqlite ? undefined : 'node:sqlite is not available'),
    async run() {
      const database = new sqlite!.DatabaseSync(':memory:')
      await run(database)
      database.close()
    },
  }
}
scenarios['sqlite-unclosed'] = {
  skip: () => (sqlite ? undefined : 'node:sqlite is not available'),
  run: () => new sqlite!.DatabaseSync(':memory:'),
}

add('test-mock', {
  fn: () => mock.fn(noop)(),
  'method-restore': () => mock.method({ a() {} }, 'a').mock.restore(),
  'getter-restore': () =>
    mock
      .getter(
        {
          get a() {
            return 1
          },
        },
        'a',
      )
      .mock.restore(),
  timers: () => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'setImmediate', 'Date'] })
    setTimeout(noop, 10)
    mock.timers.tick(10)
    mock.timers.reset()
  },
  reset: () => {
    mock.method({ a() {} }, 'a')
    mock.reset()
  },
})

const Wasm = (globalThis as any).WebAssembly
const empty = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
add('wasm', {
  instantiate: () => Wasm.instantiate(empty),
  'compile-invalid': () => expectError(() => Wasm.compile(new Uint8Array(4))),
  memory: () => new Wasm.Memory({ initial: 1 }).grow(1),
  table: () => new Wasm.Table({ initial: 1, element: 'anyfunc' }),
  streaming: () => Wasm.instantiateStreaming(new Response(empty, { headers: { 'content-type': 'application/wasm' } })),
  global: () => new Wasm.Global({ value: 'i32', mutable: true }, 1),
})

add('process', {
  'signal-listener': () => process.on('SIGUSR2', noop).off('SIGUSR2', noop),
  'warning-event': async () => {
    const listener = () => {}
    process.on('warning', listener)
    process.emitWarning('a')
    await new Promise((resolve) => setImmediate(resolve))
    process.off('warning', listener)
  },
  'emit-warning-unique': () => process.emitWarning(`warning-${Math.random()}`, { code: `CODE-${Math.random()}` }),
  'memory-usage': () => [process.memoryUsage(), process.resourceUsage(), process.cpuUsage(), process.hrtime.bigint()],
  report: () => process.report.getReport(),
  'active-resources': () => process.getActiveResourcesInfo(),
  env: () => {
    process.env.NODE_E2E = 'a'
    delete process.env.NODE_E2E
  },
  'finalization-register': () => (process as any).finalization?.register({}, noop),
  'finalization-unregister': () => {
    const value = {}
    ;(process as any).finalization?.register(value, noop)
    ;(process as any).finalization?.unregister(value)
  },
  'load-env-file-missing': () => expectError(() => process.loadEnvFile('./missing')),
  os: () => [os.cpus(), os.networkInterfaces(), os.userInfo()],
})
add('url', {
  parse: () => new URL('https://user:pass@example.test:8080/a?b=c#d').searchParams.get('b'),
  'search-params': () => {
    const value = new URL('https://example.test')
    value.searchParams.append('a', 'b')
    value.searchParams.sort()
  },
  legacy: () => url.format(url.parse('https://example.test/a?b=c', true)),
  'file-url': () => url.fileURLToPath(url.pathToFileURL(process.cwd())),
  pattern: () => (globalThis as any).URLPattern && new (globalThis as any).URLPattern({ pathname: '/:a' }).exec('https://example.test/b'),
  invalid: () => expectError(() => new URL('invalid')),
})
for (const constructor of [
  'Collator',
  'DateTimeFormat',
  'DisplayNames',
  'ListFormat',
  'NumberFormat',
  'PluralRules',
  'RelativeTimeFormat',
  'Segmenter',
]) {
  scenarios[`intl-${constructor}`] = {
    run: () => new (Intl as any)[constructor]('de', constructor === 'DisplayNames' ? { type: 'region' } : {}).resolvedOptions(),
  }
}
