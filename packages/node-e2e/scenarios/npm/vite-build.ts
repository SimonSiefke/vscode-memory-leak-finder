import http from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { expectError, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { vite: '8.4.5', ws: '8.23.4' }
let vite: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  vite = await importPackage('vite')
}

let counter = 0
const files: Record<string, string> = {
  'package.json': '{ "private": true, "type": "module" }',
  'index.html': '<!doctype html><script type="module" src="/main.js"></script><style>a { color: red }</style>',
  'main.js': `import { value } from './dep.js'\nimport './style.css'\nimport('./lazy.js')\ndocument.body.append(value, new URL('./asset.svg', import.meta.url).href)\n`,
  'dep.js': 'export const value = 0\n',
  'lazy.js': 'export const lazy = 1\n',
  'worker.js': 'self.postMessage(1)\n',
  'with-worker.js': `new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })\n`,
  'style.css': 'body { color: red }\n',
  'asset.svg': `<svg xmlns="http://www.w3.org/2000/svg">${'<path/>'.repeat(1000)}</svg>`,
  'syntax-error.js': 'export const = \n',
  'missing-import.js': `import './not-there.js'\n`,
  'vite.config.js': `export default { define: { X: '1' } }\n`,
  'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
  '.env': 'VITE_A=1\n',
}

const createRoot = async (name: string): Promise<string> => {
  const root = resolve(`vite-build-${name}`)
  await mkdir(root, { recursive: true })
  for (const [file, content] of Object.entries(files)) await writeFile(join(root, file), content)
  return root
}

const merge = (root: string, { build, ...rest }: any = {}) => ({
  root,
  configFile: false,
  logLevel: 'silent',
  ...rest,
  build: { write: false, emptyOutDir: true, ...build },
})

export const scenarios: Record<string, Scenario> = {}
const own = (name: string, run: (root: string) => unknown, prepare?: (root: string) => unknown) => {
  scenarios[name] = {
    async setup() {
      const root = await createRoot(name)
      await prepare?.(root)
    },
    run: () => run(resolve(`vite-build-${name}`)),
  }
}

const builds: Record<string, object> = {
  app: {},
  write: { build: { write: true } },
  sourcemap: { build: { sourcemap: true, minify: false } },
  terserless: { build: { cssMinify: 'lightningcss', minify: 'oxc' } },
  library: { build: { lib: { entry: 'dep.js', formats: ['es', 'cjs', 'umd'], name: 'lib', fileName: 'lib' } } },
  ssr: { build: { ssr: 'dep.js' } },
  worker: { build: { lib: { entry: 'with-worker.js', formats: ['es'] } } },
  manifest: { build: { manifest: true, ssrManifest: true } },
  plugin: {
    plugins: [
      { name: 'virtual', resolveId: (id: string) => (id === 'virtual' ? '\0virtual' : null), transform: noop, generateBundle: noop },
    ],
  },
}
for (const [name, config] of Object.entries(builds)) own(`build-${name}`, (root) => vite.build(merge(root, config)))
const failures: Record<string, object> = {
  'syntax-error': { build: { rolldownOptions: { input: 'syntax-error.js' } } },
  'missing-import': { build: { rolldownOptions: { input: 'missing-import.js' } } },
  'plugin-throws': { plugins: [{ name: 'fails', transform: () => Promise.reject(new Error('Expected')) }] },
  'generate-throws': { plugins: [{ name: 'fails', generateBundle: () => Promise.reject(new Error('Expected')) }] },
}
for (const [name, config] of Object.entries(failures)) {
  own(`build-fails-${name}`, (root) => expectError(() => vite.build(merge(root, config))))
}
own('build-changing-html', async (root) => {
  await writeFile(
    join(root, 'index.html'),
    `<script type="module">console.log(${++counter})</script><style>a { width: ${counter}px }</style>`,
  )
  await vite.build(merge(root))
})
own('build-changing-script', async (root) => {
  await writeFile(join(root, 'dep.js'), `export const value = ${++counter}\n`)
  await vite.build(merge(root))
})
own('build-environments', async (root) => {
  const builder = await vite.createBuilder(merge(root, { environments: { ssr: { build: { ssr: 'dep.js', write: false } } }, builder: {} }))
  await builder.buildApp()
})

const nextBuild = (watcher: any, code: string): Promise<void> =>
  new Promise((done) => {
    const listener = (event: any) => {
      event.result?.close()
      if (event.code !== code) return
      watcher.off('event', listener)
      done()
    }
    watcher.on('event', listener)
  })
const watchOptions = { build: { write: true, watch: { buildDelay: 0 } } }
own('watch-create-close', async (root) => {
  const watcher = await vite.build(merge(root, watchOptions))
  await nextBuild(watcher, 'END')
  await watcher.close()
})
own('watch-close-while-building', async (root) => {
  const watcher = await vite.build(merge(root, watchOptions))
  await watcher.close()
})
const watching = (name: string, run: (root: string, watcher: any) => Promise<void>) => {
  let watcher: any
  own(
    name,
    (root) => run(root, watcher),
    async (root) => {
      watcher = await vite.build(merge(root, watchOptions))
      await nextBuild(watcher, 'END')
    },
  )
  scenarios[name].teardown = () => watcher.close()
}
watching('watch-rebuild', async (root, watcher) => {
  const built = nextBuild(watcher, 'END')
  await writeFile(join(root, 'dep.js'), `export const value = ${++counter}\n`)
  await built
})
watching('watch-error-recover', async (root, watcher) => {
  const failed = nextBuild(watcher, 'ERROR')
  await writeFile(join(root, 'dep.js'), 'export const value = (\n')
  await failed
  const built = nextBuild(watcher, 'END')
  await writeFile(join(root, 'dep.js'), `export const value = ${++counter}\n`)
  await built
})

const get = async (port: number, path: string) => {
  const response = await nextEvent(http.get({ host: '127.0.0.1', port, path, agent: false }), 'response')
  await waitForClose(response.resume())
}
const preview = async (root: string, config: object = {}) => {
  const server = await vite.preview({ ...merge(root, { build: { write: true }, ...config }), preview: { host: '127.0.0.1', port: 0 } })
  return { server, port: (server.httpServer.address() as AddressInfo).port }
}
const buildFirst = (root: string) => vite.build(merge(root, { build: { write: true } }))
own(
  'preview-create-close',
  async (root) => {
    const { port, server } = await preview(root)
    await get(port, '/')
    await get(port, '/missing.js')
    await server.close()
  },
  buildFirst,
)
{
  let current: Awaited<ReturnType<typeof preview>>
  own(
    'preview-requests',
    async () => {
      await get(current.port, '/')
      await get(current.port, '/route')
    },
    async (root) => {
      await buildFirst(root)
      current = await preview(root)
    },
  )
  scenarios['preview-requests'].teardown = () => current.server.close()
}

for (const command of ['serve', 'build']) {
  own(`resolve-config-${command}`, (root) =>
    vite.resolveConfig(
      { root, configFile: false, logLevel: 'silent', plugins: [{ name: 'x', config: () => ({ define: { a: '1' } }) }] },
      command,
    ),
  )
}
for (const loader of ['bundle', 'runner', 'native']) {
  own(`load-config-file-${loader}`, (root) =>
    vite.loadConfigFromFile({ command: 'serve', mode: 'development' }, join(root, 'vite.config.js'), root, 'silent', undefined, loader),
  )
}
own('load-config-file-fails', (root) =>
  expectError(() => vite.loadConfigFromFile({ command: 'serve', mode: 'x' }, join(root, 'syntax-error.js'), root, 'silent')),
)
own('runner-import', (root) => vite.runnerImport(join(root, 'dep.js'), { root, configFile: false, logLevel: 'silent' }))
own('load-env', (root) => vite.loadEnv('development', root))
own('transform-oxc', () => vite.transformWithOxc(`export const x: number = ${++counter}`, 'x.ts'))
own('transform-oxc-error', () => expectError(() => vite.transformWithOxc('const = 1', 'x.ts')))
own('module-runner-transform', () => vite.moduleRunnerTransform(`import a from 'a'; export default a + ${++counter}`, null, '/x.js', ''))
own('parse', async () => {
  vite.parseSync('x.js', `const x = ${++counter}`)
  await vite.parseAstAsync(`const x = ${counter}`)
})
own('minify', () => vite.minify('x.js', `const value = ${++counter}; console.log(value)`))
{
  let config: any
  own(
    'preprocess-css',
    (root) => vite.preprocessCSS(`.a { width: ${++counter}px; .b & { color: red } }`, join(root, 'x.module.css'), config),
    async (root) => {
      config = await vite.resolveConfig({ root, configFile: false, logLevel: 'silent' }, 'serve')
    },
  )
}
own('create-logger', () => {
  const logger = vite.createLogger('silent', { allowClearScreen: false })
  logger.warnOnce(`message ${++counter}`)
  logger.error('error', { error: new Error('Expected') })
})
own('custom-dev-environment', async (root) => {
  const config = await vite.resolveConfig({ root, configFile: false, logLevel: 'silent', environments: { custom: {} } }, 'serve')
  const environment = vite.createRunnableDevEnvironment('custom', config, { hot: true, transport: vite.createServerHotChannel() })
  await environment.init()
  await environment.runner.import('/dep.js')
  await environment.close()
})
own('fetchable-dev-environment', async (root) => {
  const config = await vite.resolveConfig({ root, configFile: false, logLevel: 'silent', environments: { custom: {} } }, 'serve')
  const environment = vite.createFetchableDevEnvironment('custom', config, { hot: false, handleRequest: () => new Response('ok') })
  await environment.init()
  await environment.dispatchFetch(new Request('http://localhost/'))
  await environment.close()
})
