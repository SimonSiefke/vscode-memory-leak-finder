import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { callback, expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { webpack: '5.114.2', 'webpack-dev-middleware': '8.9.1', ws: '8.23.4' }
let webpack: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  webpack = (await importPackage('webpack')).default
}

let counter = 0
const files: Record<string, string> = {
  'index.js': `import { value } from './dep.js'\nimport data from './data.json'\nimport('./lazy.js')\nconsole.log(value, data)\nif (module.hot) module.hot.accept('./dep.js')\n`,
  'dep.js': 'export const value = 0\n',
  'lazy.js': 'export const lazy = 1\n',
  'worker.js': 'postMessage(1)\n',
  'with-worker.js': `new Worker(new URL('./worker.js', import.meta.url))\n`,
  'data.json': '{ "a": 1 }',
  'asset.txt': 'asset',
  'with-asset.js': `console.log(new URL('./asset.txt', import.meta.url))\n`,
  'style.css': 'body { color: red }\n',
  'with-style.js': `import './style.css'\n`,
  'other.js': `import { value } from './dep.js'\nconsole.log('other', value)\n`,
  'syntax-error.js': 'export const = \n',
  'missing-import.js': `import './not-there.js'\n`,
  'context.js': `const load = (name) => import('./context/' + name + '.js')\nload('a')\n`,
  'context/a.js': 'export default 1\n',
  'loader.cjs': 'module.exports = function (source) { this.addDependency(__filename); return source }\n',
  'throwing-loader.cjs': `module.exports = () => { throw new Error('Expected') }\n`,
}

const createRoot = async (name: string): Promise<string> => {
  const root = resolve(`webpack-${name}`)
  await mkdir(join(root, 'context'), { recursive: true })
  for (const [file, content] of Object.entries(files)) await writeFile(join(root, file), content)
  return root
}

const configure = (root: string, extra: any = {}): any => ({
  mode: 'development',
  devtool: false,
  context: root,
  entry: './index.js',
  infrastructureLogging: { level: 'none' },
  ...extra,
  output: { path: join(root, 'dist'), ...extra.output },
})

const close = (closeable: any) => callback<void>((done) => closeable.close(done))

const runCompiler = async (compiler: any, failing = false): Promise<any> => {
  const stats = await callback<any>((done) => compiler.run(done))
  if (stats.hasErrors() !== failing) throw new Error(stats.toString())
  return stats
}

const build = async (config: any, failing = false) => {
  const compiler = webpack(config)
  await runCompiler(compiler, failing)
  await close(compiler)
}

export const scenarios: Record<string, Scenario> = {}
const own = (name: string, run: (root: string) => unknown, prepare?: (root: string) => unknown) => {
  scenarios[name] = {
    async setup() {
      const root = await createRoot(name)
      await prepare?.(root)
    },
    run: () => run(resolve(`webpack-${name}`)),
  }
}

const plugins: Record<string, () => object[]> = {
  define: () => [new webpack.DefinePlugin({ X: '1' })],
  provide: () => [new webpack.ProvidePlugin({ dep: './dep.js' })],
  progress: () => [new webpack.ProgressPlugin(noop)],
  banner: () => [new webpack.BannerPlugin('banner')],
  hot: () => [new webpack.HotModuleReplacementPlugin()],
  'module-federation': () => [
    new webpack.container.ModuleFederationPlugin({ name: 'app', filename: 'remote.js', exposes: { './dep': './dep.js' }, shared: {} }),
  ],
  dll: () => [new webpack.DllPlugin({ name: 'dll', path: resolve('webpack-build-dll/manifest.json') })],
  virtual: () => [new webpack.NormalModuleReplacementPlugin(/lazy\.js$/, './dep.js')],
}
const builds: Record<string, object | (() => object)> = {
  development: {},
  production: { mode: 'production', optimization: { minimize: false } },
  'production-minimized': { mode: 'production' },
  'source-map': { devtool: 'source-map' },
  'eval-source-map': { devtool: 'eval-source-map' },
  'memory-cache': { cache: { type: 'memory' } },
  'no-cache': { cache: false },
  'split-chunks': {
    entry: { a: './index.js', b: './other.js' },
    optimization: { splitChunks: { chunks: 'all', minSize: 0 }, runtimeChunk: 'single' },
  },
  worker: { entry: './with-worker.js' },
  asset: { entry: './with-asset.js' },
  css: { entry: './with-style.js', experiments: { css: true } },
  'context-module': { entry: './context.js' },
  loader: () => ({ module: { rules: [{ test: /\.js$/, use: './loader.cjs' }] } }),
  'module-output': { experiments: { outputModule: true }, output: { module: true, library: { type: 'module' } } },
  records: () => ({ recordsPath: resolve('webpack-build-records/records.json') }),
  profile: { profile: true },
  'function-entry': { entry: () => Promise.resolve('./index.js') },
  'clean-output': { output: { clean: true } },
  node: { target: 'node', externals: [/^node:/] },
  ...Object.fromEntries(Object.entries(plugins).map(([name, create]) => [`plugin-${name}`, () => ({ plugins: create() })])),
}
for (const [name, extra] of Object.entries(builds)) {
  own(`build-${name.replace('plugin-dll', 'dll')}`, (root) => build(configure(root, typeof extra === 'function' ? extra() : extra)))
}

const failures: Record<string, object> = {
  'syntax-error': { entry: './syntax-error.js' },
  'missing-import': { entry: './missing-import.js' },
  'missing-entry': { entry: './nope.js' },
  loader: { module: { rules: [{ test: /\.js$/, use: './throwing-loader.cjs' }] } },
}
for (const [name, extra] of Object.entries(failures)) own(`build-fails-${name}`, (root) => build(configure(root, extra), true))
own('build-fails-hook-throws', async (root) => {
  const compiler = webpack(configure(root))
  compiler.hooks.emit.tapPromise('test', () => Promise.reject(new Error('Expected')))
  await expectError(() => callback((done) => compiler.run(done)))
  await close(compiler)
})
own('build-invalid-config', (root) => expectError(() => webpack(configure(root, { nope: true }))))
own('build-without-run', async (root) => close(webpack(configure(root))))
own('build-stats', async (root) => {
  const compiler = webpack(configure(root))
  const stats = await runCompiler(compiler)
  stats.toJson({ all: true })
  stats.toString()
  await close(compiler)
})
own('build-child-compiler', async (root) => {
  const compiler = webpack(configure(root))
  compiler.hooks.make.tapAsync('child', (compilation: any, done: any) => {
    const child = compilation.createChildCompiler('child', { filename: 'child.js' }, [new webpack.EntryPlugin(root, './other.js')])
    child.runAsChild(done)
  })
  await runCompiler(compiler)
  await close(compiler)
})
own('build-multi-compiler', async (root) => {
  await build([
    configure(root, { name: 'a', output: { filename: 'a.js' } }),
    configure(root, { name: 'b', entry: './other.js', dependencies: ['a'], output: { filename: 'b.js' } }),
  ])
})
own('build-changing-define', (root) => build(configure(root, { plugins: [new webpack.DefinePlugin({ X: String(++counter) })] })))
own('build-changing-file', async (root) => {
  await writeFile(join(root, 'dep.js'), `export const value = ${++counter}\n`)
  await build(configure(root))
})
own('filesystem-cache', (root) =>
  build(configure(root, { cache: { type: 'filesystem', cacheDirectory: join(root, 'cache'), idleTimeoutForInitialStore: 0 } })),
)
own('filesystem-cache-changing-file', async (root) => {
  await writeFile(join(root, 'dep.js'), `export const value = ${++counter}\n`)
  await build(configure(root, { cache: { type: 'filesystem', cacheDirectory: join(root, 'cache'), maxMemoryGenerations: 1 } }))
})
own('dll-reference', (root) =>
  build(configure(root, { plugins: [new webpack.DllReferencePlugin({ manifest: { name: 'x', content: { './dep.js': { id: 1 } } } })] })),
)
// Validators are cached per schema object.
const schema = { type: 'object' }
own('validate-schema', (root) => {
  webpack.validate(configure(root))
  webpack.validateSchema(schema, {}, { name: 'test' })
})

const persistent = (name: string, extra: () => object, run: (compiler: any, root: string) => Promise<unknown>) => {
  let compiler: any
  own(
    name,
    (root) => run(compiler, root),
    (root) => {
      compiler = webpack(configure(root, extra()))
    },
  )
  scenarios[name].teardown = () => close(compiler)
}
const rewrite = (root: string, file = 'dep.js') => writeFile(join(root, file), `export const value = ${++counter}\n`)
for (const [name, extra] of Object.entries({
  'no-cache': () => ({ cache: false }),
  memory: () => ({ cache: { type: 'memory' } }),
  'memory-generations': () => ({ cache: { type: 'memory', maxGenerations: 1 } }),
  filesystem: () => ({ cache: { type: 'filesystem', cacheDirectory: resolve('webpack-rerun-filesystem/cache'), maxMemoryGenerations: 1 } }),
  production: () => ({ mode: 'production', optimization: { minimize: false } }),
  hot: () => ({ plugins: [new webpack.HotModuleReplacementPlugin()] }),
})) {
  persistent(`rerun-${name}`, extra, async (compiler, root) => {
    await rewrite(root)
    await runCompiler(compiler)
  })
}
persistent(
  'rerun-new-module',
  () => ({ cache: { type: 'memory', maxGenerations: 1 } }),
  async (compiler, root) => {
    await writeFile(join(root, 'dep.js'), `import './dep-${++counter}.js'\nexport const value = 1\n`)
    await writeFile(join(root, `dep-${counter}.js`), 'export default 1\n')
    await runCompiler(compiler)
    await rm(join(root, `dep-${counter}.js`))
  },
)
persistent(
  'rerun-error-recover',
  () => ({}),
  async (compiler, root) => {
    await writeFile(join(root, 'dep.js'), 'export const = \n')
    await runCompiler(compiler, true)
    await rewrite(root)
    await runCompiler(compiler)
  },
)

const createWatcher = (compiler: any, options: object = { aggregateTimeout: 0 }) => {
  let settle: { resolve: (stats: any) => void; reject: (error: Error) => void } | undefined
  const next = (): Promise<any> => new Promise((resolve, reject) => (settle = { resolve, reject }))
  const first = next()
  const watching = compiler.watch(options, (error: Error | null, stats: any) => (error ? settle?.reject(error) : settle?.resolve(stats)))
  return { watching, next, first }
}
type Watcher = ReturnType<typeof createWatcher>
own('watch-create-close', async (root) => {
  const compiler = webpack(configure(root))
  const { first, watching } = createWatcher(compiler)
  await first
  await close(watching)
  await close(compiler)
})
own('watch-close-while-building', async (root) => {
  const compiler = webpack(configure(root))
  const { watching } = createWatcher(compiler)
  await close(watching)
  await close(compiler)
})
own('watch-poll-create-close', async (root) => {
  const compiler = webpack(configure(root))
  const { first, watching } = createWatcher(compiler, { aggregateTimeout: 0, poll: 20 })
  await first
  await close(watching)
  await close(compiler)
})
own('watch-multi-compiler', async (root) => {
  const compiler = webpack([
    configure(root, { name: 'a', output: { filename: 'a.js' } }),
    configure(root, { name: 'b', output: { filename: 'b.js' } }),
  ])
  const { first, watching } = createWatcher(compiler)
  await first
  await close(watching)
  await close(compiler)
})
persistent(
  'watch-again-same-compiler',
  () => ({}),
  async (compiler) => {
    const { first, watching } = createWatcher(compiler)
    await first
    await close(watching)
  },
)

const until = async (watcher: Watcher, change: () => Promise<unknown>, matches: (stats: any) => boolean) => {
  let built = watcher.next()
  await change()
  while (!matches(await built)) built = watcher.next()
}
const inOutput = (text: string) => (stats: any) =>
  !stats.hasErrors() && [...stats.compilation.modules].some((module: any) => module._source?.source().includes(text))
const watched = (
  name: string,
  run: (watcher: Watcher, root: string) => Promise<unknown>,
  extra: () => object = () => ({}),
  options?: object,
) => {
  let compiler: any
  let watcher: Watcher
  own(
    name,
    (root) => run(watcher, root),
    async (root) => {
      compiler = webpack(configure(root, extra()))
      watcher = createWatcher(compiler, options)
      await watcher.first
    },
  )
  scenarios[name].teardown = async () => {
    await close(watcher.watching)
    await close(compiler)
  }
}
const changeAndRebuild = (watcher: Watcher, root: string) =>
  until(
    watcher,
    () => rewrite(root),
    (stats) => inOutput(`value = ${counter}\n`)(stats),
  )
watched('watch-change', changeAndRebuild)
watched('watch-change-hot', changeAndRebuild, () => ({ plugins: [new webpack.HotModuleReplacementPlugin()] }))
watched('watch-change-production', changeAndRebuild, () => ({ mode: 'production', optimization: { minimize: false } }))
watched('watch-change-poll', changeAndRebuild, undefined, { aggregateTimeout: 0, poll: 10 })
watched('watch-change-filesystem-cache', changeAndRebuild, () => ({
  cache: { type: 'filesystem', cacheDirectory: resolve('webpack-watch-change-filesystem-cache/cache'), maxMemoryGenerations: 1 },
}))
watched('watch-change-lazy-compilation', changeAndRebuild, () => ({ experiments: { lazyCompilation: { entries: false, imports: true } } }))
watched('watch-change-child-compiler', changeAndRebuild, () => ({
  plugins: [
    (compiler: any) =>
      compiler.hooks.make.tapAsync('child', (compilation: any, done: any) => {
        const child = compilation.createChildCompiler('child', { filename: 'child.js' }, [
          new webpack.EntryPlugin(compiler.context, './other.js'),
        ])
        child.runAsChild(done)
      }),
  ],
}))
watched('watch-change-split-chunks', changeAndRebuild, () => ({
  entry: { a: './index.js', b: './other.js' },
  optimization: { splitChunks: { chunks: 'all', minSize: 0 } },
}))
watched('watch-change-content-hash', changeAndRebuild, () => ({ output: { filename: '[name].[contenthash].js', clean: true } }))
watched('watch-error-recover', async (watcher, root) => {
  await until(
    watcher,
    () => writeFile(join(root, 'dep.js'), 'export const = \n'),
    (stats) => stats.hasErrors(),
  )
  await changeAndRebuild(watcher, root)
})
watched('watch-missing-import-recover', async (watcher, root) => {
  await until(
    watcher,
    () => writeFile(join(root, 'dep.js'), `import './later.js'\nexport const value = 1\n`),
    (stats) => stats.hasErrors(),
  )
  await until(
    watcher,
    () => writeFile(join(root, 'later.js'), 'export default 1\n'),
    (stats) => !stats.hasErrors(),
  )
  await changeAndRebuild(watcher, root)
  await rm(join(root, 'later.js'))
})
watched(
  'watch-new-module',
  async (watcher, root) => {
    const name = `new-${++counter}.js`
    await writeFile(join(root, name), 'export default 1\n')
    await until(watcher, () => writeFile(join(root, 'dep.js'), `import './${name}'\nexport const value = 1\n`), inOutput(name))
    await changeAndRebuild(watcher, root)
    await rm(join(root, name))
  },
  () => ({ cache: { type: 'memory', maxGenerations: 1 } }),
)
watched(
  'watch-context-add-remove',
  async (watcher, root) => {
    const name = `added-${++counter}`
    const path = join(root, 'context', `${name}.js`)
    const has = (stats: any) => [...stats.compilation.modules].some((module: any) => module.resource === path)
    await until(watcher, () => writeFile(path, 'export default 1\n'), has)
    await until(
      watcher,
      () => rm(path),
      (stats) => !has(stats),
    )
  },
  () => ({ entry: './context.js', cache: { type: 'memory', maxGenerations: 1 } }),
)
watched('watch-rename-file', async (watcher, root) => {
  await until(
    watcher,
    () => rename(join(root, 'lazy.js'), join(root, 'lazy2.js')),
    (stats) => stats.hasErrors(),
  )
  await until(
    watcher,
    () => rename(join(root, 'lazy2.js'), join(root, 'lazy.js')),
    (stats) => !stats.hasErrors(),
  )
})
watched('watch-invalidate', async ({ next, watching }) => {
  const built = next()
  watching.invalidate()
  await built
})
watched('watch-suspend-resume', async (watcher, root) => {
  watcher.watching.suspend()
  await rewrite(root)
  const built = watcher.next()
  watcher.watching.resume()
  watcher.watching.invalidate()
  await built
})
