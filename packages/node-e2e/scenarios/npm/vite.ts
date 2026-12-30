import http from 'node:http'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { callback, expectError, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { vite: '8.4.5', ws: '8.23.4' }
let vite: any
let WebSocket: any
let WebSocketServer: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  vite = await importPackage('vite')
  ;({ WebSocket, WebSocketServer } = await importPackage('ws'))
}

let counter = 0

const files: Record<string, string> = {
  'package.json': '{ "private": true, "type": "module" }',
  'index.html': '<!doctype html><div id="app"></div><script type="module" src="/main.js"></script>',
  'main.js': `import { value } from './dep.js'\nimport './style.css'\ndocument.body.append(value)\nimport.meta.hot?.accept('./dep.js', () => {})\n`,
  'dep.js': 'export const value = 0\n',
  'style.css': 'body { color: red }\n',
  'module.module.css': '.a { color: red } .b { composes: a }\n',
  'data.json': '{ "a": 1 }\n',
  'typed.ts': 'export const typed: number = 1\n',
  'lib.js': `export { value } from './dep.js'\nexport const lazy = () => import('./typed.ts')\n`,
  'server.js': `import { value } from './dep.js'\nexport const render = () => 'value ' + value\nexport const fail = () => { throw new Error('Expected') }\n`,
  'hot.js': `export const state = import.meta.hot ? 'hot' : 'cold'\nif (import.meta.hot) { import.meta.hot.accept(() => {}); import.meta.hot.dispose(() => {}) }\n`,
  'throws.js': `throw new Error('Expected')\n`,
  'syntax-error.js': 'export const = \n',
  'missing-import.js': `import './not-there.js'\n`,
  'public/file.txt': 'public',
}

const createRoot = async (name: string): Promise<string> => {
  const root = resolve(`vite-${name}`)
  await mkdir(join(root, 'public'), { recursive: true })
  for (const [file, content] of Object.entries(files)) await writeFile(join(root, file), content)
  return root
}

const merge = (root: string, { server, ...rest }: any = {}) => ({
  root,
  configFile: false,
  envDir: false,
  logLevel: 'silent',
  optimizeDeps: { noDiscovery: true },
  ...rest,
  server: { host: '127.0.0.1', port: 0, ...server },
})

const createServer = async (root: string, config: any = {}) => {
  const server = await vite.createServer(merge(root, config))
  if (!server.config.server.middlewareMode) await server.listen()
  return server
}

const createWatchedServer = async (root: string, config: any = {}) => {
  const server = await vite.createServer(merge(root, config))
  await Promise.all([nextEvent(server.watcher, 'ready'), server.listen()])
  return server
}

const portOf = (server: any): number => (server.httpServer.address() as AddressInfo).port

const get = async (server: any, path: string, headers: object = {}, ending = 'read'): Promise<number> => {
  const request = http.get({ host: '127.0.0.1', port: portOf(server), path, agent: false, headers: { ...headers } })
  request.on('error', noop)
  if (ending === 'abort') {
    await nextEvent(request, 'socket')
    request.destroy()
    await waitForClose(request)
    return 0
  }
  const response = await nextEvent(request, 'response')
  response.on('error', noop)
  if (ending === 'destroy-after-data') await nextEvent(response, 'data')
  if (ending.startsWith('destroy')) response.destroy()
  else response.resume()
  await waitForClose(response)
  return response.statusCode
}

const connect = async (server: any) => {
  const socket = new WebSocket(`ws://127.0.0.1:${portOf(server)}/?token=${server.config.webSocketToken}`, 'vite-hmr')
  const connected = nextEvent(socket, 'message')
  await nextEvent(socket, 'open')
  await connected
  return socket
}

const nextMessage = (socket: any, type: string): Promise<any> =>
  new Promise((done) => {
    const listener = (raw: any) => {
      const message = JSON.parse(String(raw))
      if (message.type !== type) return
      socket.off('message', listener)
      done(message)
    }
    socket.on('message', listener)
  })

export const scenarios: Record<string, Scenario> = {}

interface Context {
  root: string
  server: any
  socket: any
}

const withServer = (
  name: string,
  run: (context: Context) => unknown,
  { config, prepare, connected }: { config?: any; prepare?: (context: Context) => unknown; connected?: boolean } = {},
) => {
  const context = {} as Context
  scenarios[name] = {
    async setup() {
      context.root = await createRoot(name)
      const options = typeof config === 'function' ? config(context.root) : config
      context.server = options?.server?.middlewareMode
        ? await createServer(context.root, options)
        : await createWatchedServer(context.root, options)
      if (connected) context.socket = await connect(context.server)
      await prepare?.(context)
    },
    run: () => run(context),
    async teardown() {
      context.socket?.terminate()
      await context.server.close()
    },
  }
}

const requests: Record<string, { path: string; headers?: object }> = {
  html: { path: '/', headers: { accept: 'text/html' } },
  js: { path: '/main.js' },
  css: { path: '/style.css', headers: { accept: 'text/css,*/*' } },
  'css-import': { path: '/style.css?import' },
  'css-module': { path: '/module.module.css?import' },
  json: { path: '/data.json?import' },
  ts: { path: '/typed.ts' },
  url: { path: '/public/file.txt?url&import' },
  raw: { path: '/dep.js?raw&import' },
  public: { path: '/file.txt' },
  client: { path: '/@vite/client' },
  'not-found': { path: '/nope.js' },
  'spa-fallback': { path: '/some/route', headers: { accept: 'text/html' } },
  'syntax-error': { path: '/syntax-error.js' },
  'missing-import': { path: '/missing-import.js' },
  forbidden: { path: '/.env' },
  timestamp: { path: '/dep.js?t=' },
}
for (const [name, { headers, path }] of Object.entries(requests)) {
  withServer(`request-${name}`, ({ server }) =>
    get(server, name === 'timestamp' ? `${path}${1_700_000_000_000 + ++counter}` : path, headers),
  )
}
withServer('request-etag', ({ server }) => get(server, '/dep.js', { 'if-none-match': '"nope"' }))
withServer('request-abort', ({ server }) => get(server, '/main.js', {}, 'abort'))
withServer('request-destroy-response', ({ server }) => get(server, '/main.js', {}, 'destroy'))
withServer('request-abort-during-transform', ({ server }) => get(server, `/slow.js`, {}, 'abort'), {
  config: { plugins: [{ name: 'slow', resolveId: (id: string) => (id === '/slow.js' ? id : null), load: () => 'export {}' }] },
})

const edit = async ({ root }: Context, file: string, content: string) => {
  // The file watcher of Vite ignores changes that follow within 50 ms.
  await delay(60)
  await writeFile(join(root, file), content)
}

withServer(
  'hmr-update',
  async (context) => {
    const updated = nextMessage(context.socket, 'update')
    await edit(context, 'dep.js', `export const value = ${++counter}\n`)
    await updated
    await get(context.server, '/dep.js')
  },
  { connected: true, prepare: async ({ server }) => (await get(server, '/main.js'), await get(server, '/dep.js')) },
)
withServer(
  'hmr-css-update',
  async (context) => {
    const updated = nextMessage(context.socket, 'update')
    await edit(context, 'style.css', `body { color: #${String(++counter).padStart(6, '0')} }\n`)
    await updated
    await get(context.server, '/style.css?import')
  },
  { connected: true, prepare: async ({ server }) => (await get(server, '/main.js'), await get(server, '/style.css?import')) },
)
withServer(
  'hmr-full-reload',
  async (context) => {
    const reloaded = nextMessage(context.socket, 'full-reload')
    await edit(context, 'index.html', `${files['index.html']}<!-- ${++counter} -->`)
    await reloaded
    await get(context.server, '/', { accept: 'text/html' })
  },
  { connected: true, prepare: ({ server }) => get(server, '/', { accept: 'text/html' }) },
)
withServer(
  'hmr-error-recover',
  async (context) => {
    let updated = nextMessage(context.socket, 'update')
    await edit(context, 'dep.js', 'export const value = (\n')
    await updated
    await get(context.server, '/dep.js')
    updated = nextMessage(context.socket, 'update')
    await edit(context, 'dep.js', `export const value = ${++counter}\n`)
    await updated
    await get(context.server, '/dep.js')
  },
  { connected: true, prepare: async ({ server }) => (await get(server, '/main.js'), await get(server, '/dep.js')) },
)
withServer(
  'hmr-change-imports',
  async (context) => {
    const reloaded = nextMessage(context.socket, 'full-reload')
    await edit(context, 'lib.js', ++counter % 2 ? `import './typed.ts'\n` : `import './dep.js'\nimport './hot.js'\n`)
    await reloaded
    await get(context.server, '/lib.js')
  },
  { connected: true, prepare: ({ server }) => get(server, '/lib.js') },
)
const createAndDelete =
  (name: () => string) =>
  async (context: Context): Promise<void> => {
    const file = name()
    const path = join(context.root, file)
    const { watcher } = context.server
    // The file watcher of Vite merges changes of a file that follow quickly.
    await delay(150)
    let done = nextEvent(watcher, 'add')
    await writeFile(path, `import './dep.js'\nexport const x = ${++counter}\n`)
    await done
    await get(context.server, `/${file}`)
    done = nextEvent(watcher, 'unlink')
    await rm(path)
    await done
  }
withServer(
  'hmr-create-delete-same-file',
  createAndDelete(() => 'created.js'),
)
withServer(
  'hmr-create-delete-new-file',
  createAndDelete(() => `created-${++counter}.js`),
)
withServer(
  'hmr-custom-event',
  async ({ server, socket }) => {
    const received = new Promise<any>((done) =>
      server.ws.on('test:from-client', function listener(data: any, client: any) {
        server.ws.off('test:from-client', listener)
        client.send('test:from-server', data)
        done(data)
      }),
    )
    const answer = nextMessage(socket, 'custom')
    socket.send(JSON.stringify({ type: 'custom', event: 'test:from-client', data: { x: 1 } }))
    await received
    await answer
  },
  { connected: true },
)
withServer(
  'hmr-invalidate',
  async (context) => {
    let updated = nextMessage(context.socket, 'update')
    await edit(context, 'hot.js', `${files['hot.js']}// ${++counter}\n`)
    await updated
    await get(context.server, '/hot.js')
    updated = nextMessage(context.socket, 'full-reload')
    context.socket.send(JSON.stringify({ type: 'custom', event: 'vite:invalidate', data: { path: '/hot.js', message: 'no' } }))
    await updated
    await get(context.server, '/hot-parent.js')
  },
  {
    connected: true,
    prepare: async (context) => {
      await edit(context, 'hot-parent.js', `import './hot.js'\n`)
      await get(context.server, '/hot-parent.js')
      await get(context.server, '/hot.js')
    },
  },
)

withServer('ws-connect-close', async ({ server }) => {
  const socket = await connect(server)
  void server.ws.clients
  socket.close()
  await waitForClose(socket)
})
withServer('ws-connect-terminate', async ({ server }) => {
  const socket = await connect(server)
  socket.terminate()
  await waitForClose(socket)
})
withServer('ws-ping', async ({ server }) => {
  const socket = new WebSocket(`ws://127.0.0.1:${portOf(server)}/`, 'vite-ping')
  await waitForClose(socket)
})
withServer('ws-server-closes-client', async ({ server }) => {
  const socket = await connect(server)
  for (const client of server.ws.clients) client.socket.terminate()
  await waitForClose(socket)
})
withServer('ws-wrong-token', async ({ server }) => {
  const socket = new WebSocket(`ws://127.0.0.1:${portOf(server)}/?token=x`, 'vite-hmr', { origin: 'http://127.0.0.1' })
  socket.on('error', noop)
  await waitForClose(socket)
})

const ssrModules = ['server.js', 'lib.js', 'data.json', 'module.module.css', 'typed.ts', 'hot.js']
const middleware = { server: { middlewareMode: true, ws: false, watch: null }, appType: 'custom' }
withServer('ssr-load-cached', ({ server }) => server.ssrLoadModule('/server.js'), { config: middleware })
withServer(
  'ssr-load-invalidated',
  async ({ server }) => {
    server.moduleGraph.invalidateAll()
    for (const name of ssrModules) await server.ssrLoadModule(`/${name}`)
  },
  { config: middleware },
)
withServer(
  'ssr-load-throws',
  async ({ server }) => {
    server.moduleGraph.invalidateAll()
    await expectError(() => server.ssrLoadModule('/throws.js', { fixStacktrace: true }))
  },
  { config: middleware },
)
withServer(
  'ssr-load-missing-import',
  async ({ server }) => {
    server.moduleGraph.invalidateAll()
    await expectError(() => server.ssrLoadModule('/missing-import.js'))
  },
  { config: middleware },
)
withServer('ssr-load-not-found', ({ server }) => expectError(() => server.ssrLoadModule('/nope.js')), { config: middleware })
withServer(
  'ssr-render-error-stack',
  async ({ server }) => {
    const { fail } = await server.ssrLoadModule('/server.js')
    try {
      fail()
    } catch (error) {
      server.ssrFixStacktrace(error)
    }
  },
  { config: middleware },
)
withServer(
  'ssr-edit-reload',
  async (context) => {
    const changed = nextEvent(context.server.watcher, 'change')
    await edit(context, 'dep.js', `export const value = ${++counter}\n`)
    await changed
    await context.server.ssrLoadModule('/server.js')
  },
  { prepare: ({ server }) => server.ssrLoadModule('/server.js') },
)
withServer('transform-index-html', ({ server }) => server.transformIndexHtml('/index.html', files['index.html']), { config: middleware })
withServer(
  'transform-index-html-inline',
  ({ server }) =>
    server.transformIndexHtml('/index.html', `<script type="module">console.log(${++counter})</script><style>a{color:red}</style>`),
  { config: middleware },
)
withServer(
  'transform-request-invalidated',
  async ({ server }) => {
    server.moduleGraph.invalidateAll()
    await server.transformRequest('/main.js')
    await server.warmupRequest('/dep.js')
    await server.waitForRequestsIdle()
  },
  { config: middleware },
)
withServer(
  'reload-module',
  async ({ server }) => {
    await server.reloadModule(await server.moduleGraph.getModuleByUrl('/dep.js'))
    await server.transformRequest('/dep.js')
  },
  { prepare: ({ server }) => server.transformRequest('/dep.js') },
)
for (const [name, options] of Object.entries({
  default: {},
  'no-hmr': { hmr: false },
  'no-sourcemap': { sourcemapInterceptor: false },
  'prepare-stack-trace': { sourcemapInterceptor: 'prepareStackTrace' },
})) {
  withServer(
    `module-runner-${name}`,
    async ({ server }) => {
      const runner = vite.createServerModuleRunner(server.environments.ssr, options)
      for (const file of ssrModules) await runner.import(`/${file}`)
      await expectError(() => runner.import('/throws.js'))
      await runner.close()
    },
    { config: middleware },
  )
}
withServer(
  'module-runner-close-while-importing',
  async ({ server }) => {
    const runner = vite.createServerModuleRunner(server.environments.ssr)
    const imported = runner.import('/server.js').catch(noop)
    await runner.close()
    await imported
  },
  { config: middleware },
)
withServer(
  'module-runner-clear-cache',
  async ({ server }) => {
    const { runner } = server.environments.ssr
    await runner.import('/hot.js')
    await runner.import('/server.js')
    runner.clearCache()
  },
  { config: middleware },
)
withServer(
  'module-runner-hmr',
  async (context) => {
    const { runner } = context.server.environments.ssr
    const changed = nextEvent(context.server.watcher, 'change')
    await edit(context, 'hot.js', `${files['hot.js']}// ${++counter}\n`)
    await changed
    await runner.import('/hot.js')
  },
  { prepare: ({ server }) => server.environments.ssr.runner.import('/hot.js') },
)

withServer('restart', ({ server }) => server.restart())
withServer('restart-force-optimize', ({ server }) => server.restart(true))
withServer('restart-connected', async ({ server }) => {
  const socket = await connect(server)
  await Promise.all([server.restart(), waitForClose(socket)])
})
withServer('restart-after-requests', async ({ server }) => {
  await get(server, '/main.js')
  await server.ssrLoadModule('/server.js')
  await server.restart()
})
withServer('restart-invalid-config', async ({ server }) => {
  server.config.inlineConfig.plugins = [{ name: 'fails', config: () => Promise.reject(new Error('Expected')) }]
  await server.restart()
})
withServer('restart-middleware-mode', ({ server }) => server.restart(), { config: { server: { middlewareMode: true, ws: { port: 0 } } } })
withServer('cli-shortcuts-restart', async ({ server }) => {
  server.bindCLIShortcuts({ print: false, customShortcuts: [] })
  await server.restart()
})

const proxyTargets: Record<string, (request: http.IncomingMessage, response: http.ServerResponse) => void> = {
  ok: (_, response) => response.end('ok'),
  destroy: (request) => request.socket.destroy(),
  halfway: (_, response) => {
    response.write('x')
    setImmediate(() => response.destroy())
  },
}
for (const [name, handler] of Object.entries(proxyTargets)) {
  let target: http.Server
  // Vite keeps the response open when the target disconnects halfway, so the client has to give up.
  withServer(`proxy-${name}`, ({ server }) => get(server, '/api/x', {}, name === 'halfway' ? 'destroy-after-data' : 'read'), {
    config: () => ({ server: { proxy: { '/api': { target: `http://127.0.0.1:${(target.address() as AddressInfo).port}` } } } }),
  })
  const { setup, teardown } = scenarios[`proxy-${name}`]
  scenarios[`proxy-${name}`].setup = async () => {
    target = http.createServer(handler)
    await callback((done) => target.listen(0, '127.0.0.1', done as () => void))
    await setup!()
  }
  scenarios[`proxy-${name}`].teardown = async () => {
    await teardown!()
    target.close()
  }
}
{
  let target: any
  withServer(
    'proxy-websocket',
    async ({ server }) => {
      const socket = new WebSocket(`ws://127.0.0.1:${portOf(server)}/socket`)
      await nextEvent(socket, 'message')
      socket.close()
      await waitForClose(socket)
    },
    {
      config: () => ({ server: { proxy: { '/socket': { target: `ws://127.0.0.1:${portOf(target)}`, ws: true } } } }),
    },
  )
  const { setup, teardown } = scenarios['proxy-websocket']
  let sockets: any
  scenarios['proxy-websocket'].setup = async () => {
    sockets = new WebSocketServer({ port: 0, host: '127.0.0.1' })
    sockets.on('connection', (socket: any) => socket.send('hello'))
    await nextEvent(sockets, 'listening')
    target = { httpServer: sockets }
    await setup!()
  }
  scenarios['proxy-websocket'].teardown = async () => {
    await teardown!()
    sockets.close()
  }
}

const own = (name: string, run: (root: string) => unknown) => {
  scenarios[name] = {
    async setup() {
      await createRoot(name)
    },
    run: () => run(resolve(`vite-${name}`)),
  }
}

const hooks = Object.fromEntries(
  ['config', 'configResolved', 'configureServer', 'buildStart', 'buildEnd', 'closeBundle', 'transform', 'watchChange', 'hotUpdate'].map(
    (hook) => [hook, noop],
  ),
)
const serverConfigs: Record<string, object> = {
  default: {},
  'middleware-mode': { server: { middlewareMode: true, ws: false } },
  'no-watch': { server: { watch: null } },
  polling: { server: { watch: { usePolling: true, interval: 20 } } },
  'ws-port': { server: { ws: { port: 0 } } },
  plugins: { plugins: [{ name: 'hooks', ...hooks }] },
  'extra-environment': { environments: { worker: {} } },
  optimizer: { optimizeDeps: { noDiscovery: false, include: [] } },
  proxy: { server: { proxy: { '/api': 'http://127.0.0.1:1' } } },
}
for (const [name, config] of Object.entries(serverConfigs)) {
  own(`server-create-close-${name}`, async (root) => {
    const server = await createServer(root, config)
    await server.close()
  })
}
own('server-create-close-without-listen', async (root) => (await vite.createServer(merge(root))).close())
own('server-create-close-after-requests', async (root) => {
  const server = await createServer(root)
  for (const { headers, path } of Object.values(requests)) await get(server, path, headers)
  await server.ssrLoadModule('/server.js')
  const socket = await connect(server)
  await Promise.all([server.close(), waitForClose(socket)])
})
own('server-create-close-during-request', async (root) => {
  const server = await createServer(root)
  const request = get(server, '/main.js', {}, 'abort')
  await server.close()
  await request
})
own('server-create-fails', (root) =>
  expectError(() => createServer(root, { plugins: [{ name: 'fails', configureServer: () => Promise.reject(new Error('Expected')) }] })),
)
own('server-build-start-fails', async (root) => {
  const server = await vite.createServer(
    merge(root, { plugins: [{ name: 'fails', buildStart: () => Promise.reject(new Error('Expected')) }] }),
  )
  await expectError(() => server.listen())
  await server.close()
})
{
  let blocker: http.Server
  own('server-port-in-use', async (root) => {
    const { port } = blocker.address() as AddressInfo
    const server = await vite.createServer(merge(root, { server: { port, strictPort: true } }))
    await expectError(() => server.listen())
    await server.close()
  })
  const { setup } = scenarios['server-port-in-use']
  scenarios['server-port-in-use'].setup = async () => {
    await setup!()
    blocker = http.createServer()
    await callback((done) => blocker.listen(0, '127.0.0.1', done as () => void))
  }
  scenarios['server-port-in-use'].teardown = () => void blocker.close()
}
{
  let parent: http.Server
  own('server-middleware-in-shared-http-server', async (root) => {
    const server = await createServer(root, { server: { middlewareMode: { server: parent }, ws: { server: parent } } })
    await server.close()
  })
  const { setup } = scenarios['server-middleware-in-shared-http-server']
  scenarios['server-middleware-in-shared-http-server'].setup = async () => {
    await setup!()
    parent = http.createServer()
    await callback((done) => parent.listen(0, '127.0.0.1', done as () => void))
  }
  scenarios['server-middleware-in-shared-http-server'].teardown = () => void parent.close()
  own('server-middleware-proxy-in-shared-http-server', async (root) => {
    const server = await createServer(root, {
      server: {
        middlewareMode: { server: parent },
        ws: { server: parent },
        proxy: { '/socket': { target: 'ws://127.0.0.1:1', ws: true } },
      },
    })
    await server.close()
  })
  scenarios['server-middleware-proxy-in-shared-http-server'].setup = async () => {
    await createRoot('server-middleware-proxy-in-shared-http-server')
    parent = http.createServer()
    await callback((done) => parent.listen(0, '127.0.0.1', done as () => void))
  }
  scenarios['server-middleware-proxy-in-shared-http-server'].teardown = () => void parent.close()
}
{
  let parent: http.Server
  withServer('restart-proxy-in-shared-http-server', ({ server }) => server.restart(), {
    config: () => ({
      server: {
        middlewareMode: { server: parent },
        ws: { server: parent },
        proxy: { '/socket': { target: 'ws://127.0.0.1:1', ws: true } },
      },
    }),
  })
  const { setup, teardown } = scenarios['restart-proxy-in-shared-http-server']
  scenarios['restart-proxy-in-shared-http-server'].setup = async () => {
    parent = http.createServer()
    await callback((done) => parent.listen(0, '127.0.0.1', done as () => void))
    await setup!()
  }
  scenarios['restart-proxy-in-shared-http-server'].teardown = async () => {
    await teardown!()
    parent.close()
  }
}
