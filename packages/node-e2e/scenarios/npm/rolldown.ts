import { AsyncLocalStorage } from 'node:async_hooks'
import { resolve } from 'node:path'
import type { Scenario } from '../../src/types.ts'

export const packages = { rolldown: '1.5.1' }
let rolldown: any
let viteResolvePlugin: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ rolldown } = await importPackage('rolldown'))
  ;({ viteResolvePlugin } = await importPackage('rolldown/experimental'))
}

const createPlugin = (options: object = {}) =>
  viteResolvePlugin({
    resolveOptions: {
      isBuild: true,
      isProduction: true,
      asSrc: false,
      preferRelative: false,
      root: resolve('.'),
      scan: false,
      mainFields: ['main'],
      conditions: [],
      externalConditions: [],
      extensions: ['.js'],
      tryIndex: true,
      preserveSymlinks: false,
      tsconfigPaths: false,
    },
    environmentConsumer: 'client',
    environmentName: 'client',
    builtins: [],
    external: [],
    noExternal: [],
    dedupe: [],
    resolveSubpathImports() {},
    ...options,
  })

class Store {
  plugin: unknown
}
const storage = new AsyncLocalStorage<Store>()
const inStore = (run: (store: Store) => unknown) => {
  const store = new Store()
  return storage.run(store, async () => run(store))
}
const virtual = { name: 'virtual', resolveId: (id: string) => id, load: () => 'export default 1' }
const build = async (plugins: unknown[], output: object = {}) => {
  const bundle = await rolldown({ input: 'entry', logLevel: 'silent', plugins })
  await bundle.generate(output)
  await bundle.close()
}

export const scenarios: Record<string, Scenario> = {
  'builtin-plugin-create': { run: () => createPlugin() },
  'builtin-plugin-callback-refers-to-plugin': {
    run() {
      const owner: { plugin?: unknown } = {}
      owner.plugin = createPlugin({ onWarn: () => owner.plugin })
    },
  },
  'builtin-plugin-resolve': { run: () => createPlugin().resolveId('./missing.js', resolve('index.js')) },
  'builtin-plugin-async-context': { run: () => inStore(() => createPlugin()) },
  'builtin-plugin-async-context-refers-to-plugin': {
    run: () => inStore((store) => void (store.plugin = createPlugin())),
  },
  'build-virtual': { run: () => build([virtual]) },
  'build-builtin-plugin': { run: () => build([virtual, createPlugin()]) },
  'build-async-context': { run: () => inStore((store) => build([(store.plugin = virtual)])) },
  'build-minify': { run: () => build([virtual], { minify: true, sourcemap: true }) },
  'build-fails': {
    run: () =>
      build([{ ...virtual, load: () => 'syntax error' }]).then(
        () => Promise.reject(new Error('The build has to fail')),
        () => {},
      ),
  },
}
