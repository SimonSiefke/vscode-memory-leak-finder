import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expectError, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

let cycle = 0
let transpiler: any
const source = `import { a } from './dependency.ts'\nexport const b: number = a + 1\nexport default () => <div>{b}</div>\n`

export const load = async () => {
  await mkdir('bundle', { recursive: true })
  await writeFile('bundle/entry.tsx', source)
  await writeFile('bundle/dependency.ts', 'export const a = 1; export const unused = 2')
  await writeFile('bundle/lazy.ts', "export const load = () => import('./dependency.ts')")
  await writeFile('bundle/style.css', '@import "./other.css"; .a { color: red; & .b { color: blue } }')
  await writeFile('bundle/other.css', '.c { background: url("./image.svg") }')
  await writeFile('bundle/image.svg', '<svg></svg>')
  await writeFile('bundle/index.html', '<link rel="stylesheet" href="./style.css"><script type="module" src="./dependency.ts"></script>')
  await writeFile('bundle/invalid.ts', 'const a = ;\nimport "./missing"')
  await writeFile('bundle/missing-import.ts', "import './does-not-exist'")
  await writeFile('bundle/virtual.ts', "import value from 'virtual:value'; console.log(value)")
  await writeFile('bundle/module.ts', 'export const value = { a: 1 }; export const get = () => value')
  await writeFile('bundle/common.cjs', 'module.exports = { get: () => module }')
  await writeFile('bundle/throws.ts', "throw new Error('expected')")
  await writeFile('bundle/data.toml', 'a = 1')
  await writeFile('bundle/data.yaml', 'a: 1')
  await writeFile('bundle/data.json', '{ "a": 1 }')
  await writeFile('bundle/data.txt', 'a')
  await writeFile(
    'bundle/graph.ts',
    'export const timer = setInterval(() => {}, 100000); export const value = {}; globalThis.graphValue = value',
  )
  transpiler = new Bun.Transpiler({ loader: 'tsx' })
}
const file = (name: string) => join(process.cwd(), 'bundle', name)

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const external = ['react', 'react/jsx-dev-runtime', 'react/jsx-runtime']
const builds: Record<string, any> = {
  entry: { entrypoints: ['entry.tsx'], external },
  minify: { entrypoints: ['entry.tsx'], external, minify: true, sourcemap: 'inline' },
  sourcemap: { entrypoints: ['entry.tsx'], external, sourcemap: 'external' },
  splitting: { entrypoints: ['lazy.ts', 'dependency.ts'], splitting: true },
  css: { entrypoints: ['style.css'] },
  html: { entrypoints: ['index.html'] },
  outdir: { entrypoints: ['dependency.ts'], outdir: 'out' },
  iife: { entrypoints: ['dependency.ts'], format: 'iife', target: 'node' },
  metafile: { entrypoints: ['dependency.ts'], metafile: true },
  'plugin-virtual': {
    entrypoints: ['virtual.ts'],
    plugins: [
      {
        name: 'virtual',
        setup(build: any) {
          build.onStart(noop)
          build.onResolve({ filter: /^virtual:/ }, ({ path }: any) => ({ path, namespace: 'virtual' }))
          build.onLoad({ filter: /.*/, namespace: 'virtual' }, async () => ({ contents: 'export default 1', loader: 'js' }))
          build.onEnd?.(noop)
        },
      },
    ],
  },
}
const failingBuilds: Record<string, any> = {
  invalid: { entrypoints: ['invalid.ts'] },
  'missing-import': { entrypoints: ['missing-import.ts'] },
  'missing-entry': { entrypoints: ['does-not-exist.ts'] },
  'plugin-throws': {
    entrypoints: ['virtual.ts'],
    plugins: [
      {
        name: 'throws',
        setup(build: any) {
          build.onResolve({ filter: /^virtual:/ }, () => {
            throw new Error('expected')
          })
        },
      },
    ],
  },
  'plugin-setup-throws': {
    entrypoints: ['dependency.ts'],
    plugins: [
      {
        name: 'throws',
        setup() {
          throw new Error('expected')
        },
      },
    ],
  },
  'plugin-load-rejects': {
    entrypoints: ['dependency.ts'],
    plugins: [
      {
        name: 'rejects',
        setup(build: any) {
          build.onLoad({ filter: /dependency/ }, async () => {
            throw new Error('expected')
          })
        },
      },
    ],
  },
}
const build = ({ entrypoints, ...options }: any) => Bun.build({ ...options, entrypoints: entrypoints.map(file) })
for (const [name, options] of Object.entries(builds)) {
  add(`build-${name}`, async () => {
    const { outputs, success } = await build(options)
    if (!success) throw new Error('Expected the build to succeed')
    await outputs[0].text()
  })
}
add('build-outputs-unread', () => build(builds.entry))
for (const [name, options] of Object.entries(failingBuilds)) {
  add(`build-${name}`, async () => {
    try {
      await build(options)
    } catch {}
  })
  add(`build-${name}-no-throw`, async () => {
    try {
      await build({ ...options, throw: false })
    } catch {}
  })
}
add('build-files-in-memory', () => Bun.build({ entrypoints: ['/entry.ts'], files: { '/entry.ts': 'export const a = 1' } }))
add('build-invalid-options', () => expectError(() => Bun.build({ entrypoints: 1 })))

add('transpiler-create', () => new Bun.Transpiler({ loader: 'tsx', define: { A: '1' }, minifyWhitespace: true }).transformSync(source))
add('transpiler-transform', () => transpiler.transform(source))
add('transpiler-transform-sync', () => transpiler.transformSync(source))
add('transpiler-transform-bytes', () => transpiler.transform(new TextEncoder().encode(source)))
add('transpiler-scan', () => {
  transpiler.scan(source)
  transpiler.scanImports(source)
})
add('transpiler-invalid', () => expectError(() => transpiler.transform('const a = ;')))
add('transpiler-invalid-sync', () => expectError(() => transpiler.transformSync('const a = ;')))
add('transpiler-invalid-scan', () => expectError(() => transpiler.scan('const a = ;')))
add('transpiler-invalid-options', () => expectError(() => new Bun.Transpiler({ loader: 'invalid', tsconfig: '{' })))

const clear = async (name: string) => {
  const { createRequire } = await import('node:module')
  const load = createRequire(file('entry.tsx'))
  load(file(name))
  delete load.cache[file(name)]
}
add('import-missing', () => expectError(() => import(file('does-not-exist.ts'))))
add('import-invalid', () => expectError(() => import(file('invalid.ts'))))
add('import-throws', () => expectError(() => import(file('throws.ts'))))
for (const name of ['module.ts', 'common.cjs', 'data.toml', 'data.yaml', 'data.json']) {
  add(`require-delete-cache-${name.replace('.', '-')}`, () => clear(name))
}
add('import-delete-cache', async () => {
  const { createRequire } = await import('node:module')
  await import(file('module.ts'))
  delete createRequire(file('entry.tsx')).cache[file('module.ts')]
})

const graphs: Record<string, (graph: any) => unknown> = {
  unused: noop,
  import: (graph) => graph.import(file('module.ts')),
  'import-timer': (graph) => graph.import(file('graph.ts')),
  'import-missing': (graph) => expectError(() => graph.import(file('does-not-exist.ts'))),
  'import-throws': (graph) => expectError(() => graph.import(file('throws.ts'))),
  'import-invalid': (graph) => expectError(() => graph.import(file('invalid.ts'))),
  run: async (graph) => {
    const { get } = await graph.import(file('module.ts'))
    graph.run(() => {
      setTimeout(noop, 100_000)
      get()
    })
  },
  'run-throws': (graph) =>
    expectError(() =>
      graph.run(() => {
        throw new Error('expected')
      }),
    ),
  'run-server': (graph) => void graph.run(() => Bun.serve({ port: 0, fetch: () => new Response() })),
  'run-fetch-pending': (graph) => void graph.run(() => fetch('http://127.0.0.1:1').catch(noop)),
  'run-listeners': (graph) =>
    graph.run(() => {
      const target = new EventTarget()
      target.addEventListener('a', () => graph)
    }),
}
for (const [name, use] of Object.entries(graphs)) {
  add(`module-graph-${name}`, async () => {
    const graph = new Bun.ModuleGraph({ globals: { tenant: { name } }, onError: noop })
    await use(graph)
    graph.dispose()
  })
  add(`module-graph-${name}-not-disposed`, async () => {
    if (name === 'run-server' || name === 'import-timer' || name === 'run') return
    await use(new Bun.ModuleGraph({ onError: noop }))
  })
}

add('plugin-register', () => {
  Bun.plugin({
    name: `plugin-${cycle++}`,
    setup: noop,
  })
})
add('plugin-clear', () => {
  Bun.plugin({
    name: 'plugin-clear',
    setup(current: any) {
      current.onLoad({ filter: /never-matches/ }, () => ({ contents: '', loader: 'js' }))
    },
  })
  Bun.plugin.clearAll()
})
