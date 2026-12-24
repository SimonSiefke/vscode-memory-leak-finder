import { AsyncLocalStorage } from 'node:async_hooks'
import { EventEmitter } from 'node:events'
import { setImmediate as nextTurn } from 'node:timers/promises'
import util from 'node:util'
import v8 from 'node:v8'
import vm from 'node:vm'
import { Worker } from 'node:worker_threads'
import { expectError, ignoreError, longLivedSignal, nextEvent, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}

// Every way to create a context, combined with everything that could keep it alive.
const contexts: Record<string, () => vm.Context> = {
  plain: () => vm.createContext({}),
  named: () => vm.createContext({}, { name: `context-${Math.random()}`, origin: 'http://localhost' }),
  'own-microtasks': () => vm.createContext({}, { microtaskMode: 'afterEvaluate' }),
  'no-code-generation': () => vm.createContext({}, { codeGeneration: { strings: false, wasm: false } }),
  'dynamic-import': () =>
    vm.createContext({}, { importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER } as vm.CreateContextOptions),
  vanilla: () => vm.createContext((vm.constants as any).DONT_CONTEXTIFY),
}
const emitter = new EventEmitter().setMaxListeners(0)
const storage = new AsyncLocalStorage()
const symbols = Symbol('node-e2e')
const uses: Record<string, (context: any) => unknown> = {
  unused: noop,
  script: (context) => vm.runInContext('globalThis.a = [1, 2, 3].map((x) => x * 2)', context),
  'shared-script': (context) => sharedScript.runInContext(context),
  'shared-script-functions': (context) => sharedFunctions.runInContext(context)(),
  'unique-script': (context) => vm.runInContext(`globalThis.a = () => ${Math.random()}`, context),
  'cached-data': (context) => new vm.Script('function a() {}', { cachedData }).runInContext(context),
  'syntax-error': (context) => expectError(() => vm.runInContext('{', context)),
  'thrown-error': (context) => expectError(() => vm.runInContext('throw new Error("stop")', context)),
  'thrown-error-stack': (context) => {
    try {
      vm.runInContext('null.a', context)
    } catch (error: any) {
      return error.stack
    }
  },
  'stack-overflow': (context) => expectError(() => vm.runInContext('(function a() { a() })()', context)),
  timeout: (context) => expectError(() => vm.runInContext('for (;;);', context, { timeout: 2 })),
  'timeout-not-reached': (context) => vm.runInContext('1', context, { timeout: 1000 }),
  'break-on-sigint': (context) => vm.runInContext('1', context, { breakOnSigint: true }),
  'compile-function': (context) => vm.compileFunction('return a', ['a'], { parsingContext: context })(1),
  'compile-function-extensions': (context) =>
    vm.compileFunction('return a', [], { parsingContext: context, contextExtensions: [{ a: 1 }] })(),
  eval: (context) => ignoreError(() => vm.runInContext('eval("1"); new Function("return 1")()', context)),
  'promise-resolved': async (context) => {
    vm.runInContext('Promise.resolve().then(() => 1)', context)
    await nextTurn()
  },
  'promise-pending': (context) => void vm.runInContext('new Promise(() => {}).then(() => {})', context),
  'promise-rejected': (context) => ignoreError(() => vm.runInContext('Promise.reject(new Error("stop"))', context)),
  'async-function-outer-promise': (context) => {
    context.wait = Promise.resolve()
    return Promise.race([vm.runInContext('(async () => { await wait })()', context), nextTurn()])
  },
  'timer-cleared': (context) => {
    context.set = setTimeout
    context.clear = clearTimeout
    vm.runInContext('clear(set(() => {}, 100000))', context)
  },
  'timer-fired': (context) =>
    new Promise((resolve) => {
      context.set = setTimeout
      context.resolve = resolve
      vm.runInContext('set(() => resolve(), 1)', context)
    }),
  'outer-listener-removed': (context) => {
    const listener = vm.runInContext('() => {}', context)
    emitter.on('a', listener).off('a', listener)
  },
  'signal-listener-removed': (context) => {
    const listener = vm.runInContext('() => {}', context)
    longLivedSignal.addEventListener('abort', listener)
    longLivedSignal.removeEventListener('abort', listener)
  },
  'signal-exposed': (context) => {
    context.signal = longLivedSignal
    vm.runInContext('signal.aborted', context)
  },
  'async-local-storage': (context) => storage.run({}, () => vm.runInContext('Promise.resolve().then(() => 1)', context)),
  'accessors-and-delete': (context) =>
    vm.runInContext(
      'Object.defineProperty(globalThis, "a", { get() { return 1 }, configurable: true }); a; delete globalThis.a; Object.keys(globalThis)',
      context,
    ),
  declarations: (context) => vm.runInContext('var a = 1; let b = 2; const c = 3; class D {}; function e() {}', context),
  'global-symbol-for': (context) => vm.runInContext('Symbol.for("node-e2e")', context),
  'weak-ref': (context) => vm.runInContext('new WeakRef({}).deref()', context),
  'finalization-registry': (context) => vm.runInContext('new FinalizationRegistry(() => {}).register({}, 1)', context),
  'weak-map-outer-key': (context) => vm.runInContext('(key) => new WeakMap([[key, globalThis]])', context)(emitter),
  'outer-weak-map-key': (context) => outerWeakMap.set(vm.runInContext('({})', context), context),
  'structured-clone': (context) => structuredClone(vm.runInContext('({ a: [1, new Map([[1, 2]])] })', context)),
  'v8-serialize': (context) => v8.serialize(vm.runInContext('({ a: 1 })', context)),
  inspect: (context) => util.inspect(vm.runInContext('({ a: class A {}, b: new Error("a") })', context)),
  'inspect-proxy': (context) => util.inspect(vm.runInContext('new Proxy({}, {})', context), { showProxy: true }),
  buffer: (context) => vm.runInContext('new Uint8Array(10000).fill(1)', context),
  'shared-buffer-wait-async': (context) =>
    void vm.runInContext('Atomics.waitAsync(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1)', context),
  'web-assembly': (context) =>
    ignoreError(() =>
      vm.runInContext('new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])))', context),
    ),
  'web-assembly-async': async (context) => {
    await Promise.race([
      ignoreError(() => vm.runInContext('WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))', context)),
      nextTurn(),
    ])
  },
  intl: (context) => vm.runInContext('new Intl.NumberFormat("de").format(1); new Date().toLocaleString()', context),
  'regexp-and-json': (context) => vm.runInContext('/a(b)/.exec("ab"); JSON.parse("[1]"); "a".replace(/a/g, "b")', context),
  generator: (context) => vm.runInContext('(function* () { yield 1; yield 2 })().next()', context),
  'async-generator': (context) => void vm.runInContext('(async function* () { yield 1; yield 2 })().next()', context),
  'nested-context': (context) => {
    context.vm = vm
    vm.runInContext('vm.runInNewContext("1")', context)
  },
  'cross-context-references': (context) => {
    const other = vm.createContext({ other: context })
    context.other = other
    vm.runInContext('globalThis.f = () => other', context)
  },
  'prepare-stack-trace': (context) =>
    ignoreError(() => vm.runInContext('Error.prepareStackTrace = (error, frames) => frames.length; new Error("a").stack', context)),
  'hot-function': (context) => vm.runInContext('let sum = 0; function add(x) { sum += x } for (let i = 0; i < 20000; i++) add(i)', context),
  'private-symbol-property': (context) => {
    context[symbols] = {}
    vm.runInContext('Object.getOwnPropertySymbols(globalThis)', context)
  },
  'freeze-global': (context) => ignoreError(() => vm.runInContext('Object.freeze(globalThis)', context)),
}
const sharedScript = new vm.Script('globalThis.a = 1')
const sharedFunctions = new vm.Script('(function outer() { return () => 1 })')
const cachedData = new vm.Script('function a() {}').createCachedData()
const outerWeakMap = new WeakMap()
for (const [kind, create] of Object.entries(contexts)) {
  for (const [name, use] of Object.entries(uses)) {
    // The rejection can't be handled, because the handlers would run in the queue of the context.
    if (kind === 'own-microtasks' && name === 'promise-rejected') continue
    scenarios[`${kind}-${name}`] = {
      // Promises of a context with its own microtask queue never settle outside of it.
      run: async () => {
        const result = use(create())
        await (kind === 'own-microtasks' ? Promise.race([result, nextTurn()]) : result)
      },
    }
  }
}

// Scripts without a new context. The script and its source should be collected.
const scripts: Record<string, () => unknown> = {
  'unique-large': () => new vm.Script(`/* ${Math.random()} ${'a'.repeat(20_000)} */`),
  'unique-function': () => new vm.Script(`(() => ${Math.random()})`).runInThisContext()(),
  'unique-filename': () => new vm.Script('1', { filename: `${Math.random()}.js` }).runInThisContext(),
  'unique-source-map-url': () => new vm.Script(`1\n//# sourceMappingURL=${Math.random()}.map`).sourceMapURL,
  'unique-source-url': () => new vm.Script(`1\n//# sourceURL=${Math.random()}.js`).runInThisContext(),
  'unique-syntax-error': () => expectError(() => new vm.Script(`{ ${Math.random()}`)),
  'produce-cached-data': () => new vm.Script(`${Math.random()}`, { produceCachedData: true }),
  'rejected-cached-data': () => new vm.Script(`${Math.random()}`, { cachedData: Buffer.from('invalid') }).cachedDataRejected,
  'compile-unique': () => vm.compileFunction(`return ${Math.random()}`)(),
  'compile-cached-data': () => (vm.compileFunction as any)(`return ${Math.random()}`, [], { produceCachedData: true }),
  'compile-import-callback': () => vm.compileFunction(`return ${Math.random()}`, [], { importModuleDynamically: (() => {}) as any })(),
  'import-callback': () => new vm.Script(`${Math.random()}`, { importModuleDynamically: (() => {}) as any }).runInThisContext(),
  'import-callback-closure': () =>
    new vm.Script(`(() => import("a${Math.random()}"))`, { importModuleDynamically: (() => {}) as any }).runInThisContext(),
  'import-main-loader': () =>
    new vm.Script(`import("node:fs"); ${Math.random()}`, {
      importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
    }).runInThisContext(),
  'timeout-this-context': () => expectError(() => new vm.Script('for (;;);').runInThisContext({ timeout: 2 })),
  'new-function': () => new Function(`return ${Math.random()}`)(),
  'indirect-eval': () => (0, eval)(`${Math.random()}`),
  'measure-memory-detailed': () => (vm as any).measureMemory({ mode: 'detailed', execution: 'eager' }),
}
for (const [name, run] of Object.entries(scripts)) scenarios[`script-${name}`] = { run }
scenarios['worker-context'] = {
  run: () =>
    nextEvent(new Worker('const vm = require("node:vm"); for (let i = 0; i < 5; i++) vm.runInNewContext("1")', { eval: true }), 'exit'),
}
