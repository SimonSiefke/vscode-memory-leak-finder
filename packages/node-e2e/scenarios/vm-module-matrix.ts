import { writeFileSync } from 'node:fs'
import module from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { expectError, ignoreError, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

export const scenarios: Record<string, Scenario> = {}
const { SourceTextModule, SyntheticModule } = vm as any
const m = module as any

// Needs --experimental-vm-modules, pass it with --node-arg.
const skip = () => (SourceTextModule ? undefined : 'vm modules are not enabled')
const fail = () => {
  throw new Error('stop')
}
const link = async (instance: any) => {
  await instance.link(noop)
  return instance
}
const modules: Record<string, () => unknown> = {
  create: () => new SourceTextModule('export default 1'),
  evaluate: async () => (await link(new SourceTextModule('export default 1'))).evaluate(),
  'evaluate-context': async () =>
    (await link(new SourceTextModule('export default a', { context: vm.createContext({ a: 1 }) }))).evaluate(),
  'evaluate-error': () => expectError(async () => (await link(new SourceTextModule('throw new Error("stop")'))).evaluate()),
  'evaluate-timeout': () => expectError(async () => (await link(new SourceTextModule('for (;;);'))).evaluate({ timeout: 5 })),
  'top-level-await': async () => (await link(new SourceTextModule('await 1; export default 1'))).evaluate(),
  'top-level-await-pending': async () => void (await link(new SourceTextModule('await new Promise(() => {})'))).evaluate(),
  'syntax-error': () => expectError(() => new SourceTextModule('{')),
  'link-error': () => expectError(() => new SourceTextModule('import "a"').link(fail)),
  'link-dependency': async () => {
    const dependency = new SyntheticModule(['default'], function (this: any) {
      this.setExport('default', 1)
    })
    const main = new SourceTextModule('import a from "a"; export default a')
    await main.link(() => dependency)
    await main.evaluate()
  },
  'link-cycle': async () => {
    const a: any = new SourceTextModule('import "b"')
    const b: any = new SourceTextModule('import "a"')
    await a.link((name: string) => (name === 'a' ? a : b))
    await a.evaluate()
  },
  'synthetic-error': () => expectError(async () => (await link(new SyntheticModule([], fail))).evaluate()),
  'import-meta': async () =>
    (await link(new SourceTextModule('import.meta.a', { initializeImportMeta: (meta: any) => (meta.a = 1) }))).evaluate(),
  'dynamic-import': async () => {
    const dependency = await link(new SourceTextModule('export default 1'))
    await dependency.evaluate()
    const main = await link(new SourceTextModule('await import("a")', { importModuleDynamically: () => dependency }))
    await main.evaluate()
  },
  'dynamic-import-error': () =>
    expectError(async () => (await link(new SourceTextModule('await import("a")', { importModuleDynamically: fail }))).evaluate()),
  'cached-data': () =>
    new SourceTextModule('export default 1', { cachedData: new SourceTextModule('export default 1').createCachedData() }),
  'script-dynamic-import': async () => {
    const dependency = await link(new SourceTextModule('export default 1'))
    await dependency.evaluate()
    await new vm.Script('import("a")', { importModuleDynamically: () => dependency }).runInThisContext()
  },
  'compile-function-dynamic-import': async () => {
    const dependency = await link(new SourceTextModule('export default 1'))
    await dependency.evaluate()
    await (vm.compileFunction as any)('return import("a")', [], { importModuleDynamically: () => dependency })()
  },
}
for (const [name, run] of Object.entries(modules)) scenarios[`module-${name}`] = { skip, run }

const other: Record<string, () => unknown> = {
  'script-dynamic-import-callback-unused': () => new vm.Script('1', { importModuleDynamically: noop as any }).runInThisContext(),
  'script-dynamic-import-rejected': () =>
    ignoreError(() => new vm.Script('import("a")', { importModuleDynamically: fail as any }).runInThisContext()),
  'compile-function-context': () => vm.compileFunction('return 1', [], { parsingContext: vm.createContext() })(),
  'context-accessors': () =>
    vm.runInContext(
      'a; b = 1; delete b',
      vm.createContext({
        get a() {
          return 1
        },
      }),
    ),
  'context-define-globals': () => vm.runInContext('var a = 1; function b() {}; class C {}; globalThis.d = b', vm.createContext()),
  'context-vanilla': () => vm.runInContext('globalThis.a = 1', vm.createContext((vm.constants as any).DONT_CONTEXTIFY)),
  'context-shared-function': () => vm.runInNewContext('callback(() => {})', { callback: noop }),
  'context-wasm': () => ignoreError(() => vm.runInNewContext('new WebAssembly.Memory({ initial: 1 })')),
  'context-finalization': () => vm.runInNewContext('new FinalizationRegistry(() => {}).register({}, 1)'),
  'context-weak-ref': () => vm.runInNewContext('new WeakRef({}).deref()'),
  'context-async-error': () => ignoreError(() => vm.runInNewContext('(async () => { throw new Error("stop") })()')),
  'context-many-scripts': () => {
    const context = vm.createContext()
    for (let index = 0; index < 5; index++) vm.runInContext(`var a${index} = () => ${index}`, context)
  },
  'context-stack-access': () =>
    ignoreError(() => vm.runInNewContext('throw new Error("stop")', {}, { filename: 'a.js', displayErrors: true })),
}
for (const [name, run] of Object.entries(other)) scenarios[`vm-${name}`] = { run }

const folder = join(process.cwd(), 'loader')
const hook = (hooks: object, use: () => unknown) => async () => {
  const handle = m.registerHooks(hooks)
  try {
    await ignoreError(use)
  } finally {
    handle.deregister()
  }
}
const loader: Record<string, () => unknown> = {
  'hooks-load': hook({ load: (url: string, context: any, next: any) => next(url, context) }, () => import('./missing.mjs' as string)),
  'hooks-resolve-error': hook({ resolve: fail }, () => import(`unknown:${'a'}`)),
  'hooks-require': hook({ resolve: (name: string, context: any, next: any) => next(name, context) }, () =>
    m.createRequire(join(folder, 'index.cjs'))('./a.cjs'),
  ),
  'source-maps-enable': () => {
    m.setSourceMapsSupport?.(true, { nodeModules: true, generatedCode: true })
    m.setSourceMapsSupport?.(false)
  },
  'source-map-delete-cache': () => {
    m.setSourceMapsSupport?.(true, { generatedCode: true })
    const require = m.createRequire(join(folder, 'index.cjs'))
    require('./mapped.cjs')
    const file = require.resolve('./mapped.cjs')
    m.findSourceMap(file)
    delete require.cache[file]
    m.setSourceMapsSupport?.(false)
  },
  'sync-builtin-exports': () => module.syncBuiltinESMExports(),
  'import-meta-resolve': () => import.meta.resolve('node:fs'),
  'import-meta-resolve-missing': () => ignoreError(() => import.meta.resolve('./missing.mjs')),
  'require-esm': () => ignoreError(() => m.createRequire(join(folder, 'index.cjs'))('./a.mjs')),
  'import-cjs': () => import(pathToFileURL(join(folder, 'a.cjs')).href),
  'import-json': () => import(pathToFileURL(join(folder, 'data.json')).href, { with: { type: 'json' } }),
  'import-json-missing-attribute': () => ignoreError(() => import(pathToFileURL(join(folder, 'data.json')).href)),
  'import-typescript': () => import(pathToFileURL(join(folder, 'a.ts')).href),
  'strip-types-invalid': () => ignoreError(() => m.stripTypeScriptTypes('enum A {}')),
  'is-builtin': () => module.isBuiltin('fs'),
}
for (const [name, run] of Object.entries(loader)) {
  scenarios[`loader-${name}`] = {
    skip: () => (name.startsWith('hooks') && !m.registerHooks ? 'module.registerHooks is not available' : undefined),
    setup() {
      process.getBuiltinModule('node:fs').mkdirSync(folder, { recursive: true })
      const map = Buffer.from('{"version":3,"sources":["a"],"names":[],"mappings":"AAAA"}').toString('base64')
      writeFileSync(join(folder, 'a.cjs'), '')
      writeFileSync(join(folder, 'a.mjs'), 'export default 1')
      writeFileSync(join(folder, 'a.ts'), 'export const a: number = 1')
      writeFileSync(join(folder, 'data.json'), '{}')
      writeFileSync(join(folder, 'mapped.cjs'), `module.exports = 1\n//# sourceMappingURL=data:application/json;base64,${map}`)
    },
    run,
  }
}
