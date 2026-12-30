import http from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { callback, listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { webpack: '5.114.2', 'webpack-dev-middleware': '8.9.1', ws: '8.23.4' }
let webpack: any
let devMiddleware: any
let WebSocket: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  webpack = (await importPackage('webpack')).default
  devMiddleware = (await importPackage('webpack-dev-middleware')).default
  ;({ WebSocket } = await importPackage('ws'))
}

let counter = 0
interface App {
  root: string
  compiler: any
  middleware: any
  server: http.Server
  port: number
}

const createRoot = async (name: string): Promise<string> => {
  const root = resolve(`dev-middleware-${name}`)
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'index.js'), `import './dep.js'\n`)
  await writeFile(join(root, 'dep.js'), 'export default 0\n')
  return root
}

const createMiddleware = (root: string, options: object, extra: object = {}) => {
  const compiler = webpack({
    mode: 'development',
    devtool: false,
    context: root,
    entry: './index.js',
    output: { path: join(root, 'dist'), filename: 'main.js' },
    infrastructureLogging: { level: 'none' },
    stats: 'none',
    watchOptions: { aggregateTimeout: 0 },
    ...extra,
  })
  return { compiler, middleware: devMiddleware(compiler, options) }
}

const valid = (middleware: any) => new Promise<any>((done) => middleware.waitUntilValid(done))

const createApp = async (name: string, options: object): Promise<App> => {
  const root = await createRoot(name)
  const { compiler, middleware } = createMiddleware(root, options)
  const server = http.createServer((request, response) =>
    middleware(request, response, (error?: Error) => {
      response.statusCode = error ? 500 : 404
      response.end()
    }),
  )
  middleware.attach(server)
  const port = await listen(server)
  await valid(middleware)
  return { root, compiler, middleware, server, port }
}

const closeMiddleware = async ({ compiler, middleware }: { compiler: any; middleware: any }) => {
  await callback((done) => middleware.close(done))
  await callback((done) => compiler.close(done))
}

const open = async ({ port }: App, path: string, options: object = {}) => {
  const request = http.request({ host: '127.0.0.1', port, path, agent: false, ...options })
  request.on('error', noop)
  request.end()
  return { request, response: await nextEvent(request, 'response') }
}

const get = async (app: App, path: string, options?: object) => {
  const { response } = await open(app, path, options)
  await waitForClose(response.resume())
}

const rebuild = async (app: App) => {
  const built = Promise.withResolvers<void>()
  app.middleware.context.callbacks.push(() => built.resolve())
  app.middleware.context.state = false
  await writeFile(join(app.root, 'dep.js'), `export default ${++counter}\n`)
  await built.promise
}

export const scenarios: Record<string, Scenario> = {}
const withApp = (name: string, run: (app: App) => Promise<unknown>, options: object = {}) => {
  let app: App
  scenarios[name] = {
    async setup() {
      app = await createApp(name, options)
    },
    run: () => run(app),
    async teardown() {
      app.server.closeAllConnections()
      app.server.close()
      await closeMiddleware(app)
    },
  }
}

withApp('get', (app) => get(app, '/main.js'))
withApp('head', (app) => get(app, '/main.js', { method: 'HEAD' }))
withApp('range', (app) => get(app, '/main.js', { headers: { range: 'bytes=0-10' } }))
withApp('range-invalid', (app) => get(app, '/main.js', { headers: { range: 'bytes=99999999-' } }))
withApp('not-found', (app) => get(app, '/nope.js'))
withApp('post', (app) => get(app, '/main.js', { method: 'POST' }))
withApp('etag', (app) => get(app, '/main.js', { headers: { 'if-none-match': 'W/"x"' } }), { etag: 'weak', lastModified: true })
withApp('cached-immutable', (app) => get(app, '/main.js'), { cacheImmutable: true, cacheControl: { maxAge: 1000 } })
withApp('destroy-response', async (app) => {
  const { response } = await open(app, '/main.js')
  response.destroy()
  await waitForClose(response)
})
withApp('abort-while-waiting-for-build', async (app) => {
  app.middleware.context.state = false
  const request = http.get({ host: '127.0.0.1', port: app.port, path: '/main.js', agent: false })
  request.on('error', noop)
  await nextEvent(app.server, 'request')
  request.destroy()
  await waitForClose(request)
  await rebuild(app)
})
withApp('rebuild', async (app) => {
  await rebuild(app)
  await get(app, '/main.js')
})
withApp('invalidate', (app) => new Promise((done) => app.middleware.invalidate(done)))
withApp('write-to-disk-rebuild', rebuild, { writeToDisk: true })
withApp('get-filename', async (app) => app.middleware.getFilenameFromUrl('/main.js'))

const events = async (app: App) => open(app, '/__webpack_hmr', { headers: { accept: 'text/event-stream' } })
withApp(
  'sse-client-destroy',
  async (app) => {
    const { request, response } = await events(app)
    await nextEvent(response, 'data')
    request.destroy()
    await waitForClose(response)
  },
  { hot: true },
)
withApp(
  'sse-two-clients-rebuild',
  async (app) => {
    const clients = [await events(app), await events(app)]
    for (const { response } of clients) response.resume()
    await rebuild(app)
    for (const { request } of clients) request.destroy()
    await Promise.all(clients.map(({ response }) => waitForClose(response)))
  },
  { hot: { progress: true } },
)
withApp('sse-forbidden', (app) => get(app, '/__webpack_hmr'), { hot: { token: 'secret' } })
withApp(
  'sse-publish',
  async (app) => {
    const { request, response } = await events(app)
    app.middleware.publish({ action: 'custom' })
    await nextEvent(response, 'data')
    request.destroy()
    await waitForClose(response)
  },
  { hot: true },
)

const websocket = async (app: App) => {
  const socket = new WebSocket(`ws://127.0.0.1:${app.port}/__webpack_hmr`)
  socket.on('error', noop)
  await nextEvent(socket, 'open')
  return socket
}
withApp(
  'ws-client-close',
  async (app) => {
    const socket = await websocket(app)
    socket.close()
    await waitForClose(socket)
  },
  { hot: { transport: 'ws' } },
)
withApp(
  'ws-client-terminate',
  async (app) => {
    const socket = await websocket(app)
    socket.terminate()
    await waitForClose(socket)
  },
  { hot: { transport: 'ws' } },
)
withApp(
  'ws-refused',
  async (app) => {
    const socket = new WebSocket(`ws://127.0.0.1:${app.port}/__webpack_hmr`)
    socket.on('error', noop)
    await waitForClose(socket)
  },
  { hot: { transport: 'ws', token: 'secret' } },
)

const own = (name: string, run: (root: string) => Promise<unknown>) => {
  scenarios[name] = {
    async setup() {
      await createRoot(name)
    },
    run: () => run(resolve(`dev-middleware-${name}`)),
  }
}
for (const [name, options] of Object.entries({
  default: {},
  'write-to-disk': { writeToDisk: true },
  'hot-sse': { hot: { progress: true } },
  'hot-ws': { hot: { transport: 'ws' } },
})) {
  own(`create-close-${name}`, async (root) => {
    const created = createMiddleware(root, options)
    await valid(created.middleware)
    await closeMiddleware(created)
  })
}
own('close-while-building', (root) => closeMiddleware(createMiddleware(root, {})))
own('create-close-with-clients', async (root) => {
  const created = createMiddleware(root, { hot: true })
  const server = http.createServer((request, response) => created.middleware(request, response, () => response.end()))
  const port = await listen(server)
  await valid(created.middleware)
  const { response } = await open({ port } as App, '/__webpack_hmr')
  const closed = waitForClose(response.resume())
  await closeMiddleware(created)
  await closed
  await callback((done) => server.close(done))
})
{
  let server: http.Server
  for (const transport of ['sse', 'ws']) {
    const name = `create-close-shared-server-${transport}`
    own(name, async (root) => {
      const created = createMiddleware(root, { hot: { transport } })
      created.middleware.attach(server)
      await valid(created.middleware)
      await closeMiddleware(created)
    })
    const { setup } = scenarios[name]
    scenarios[name].setup = async () => {
      await setup!()
      server ??= http.createServer()
      if (!server.listening) await listen(server)
    }
    scenarios[name].teardown = () => void server.close()
  }
}
own('request-after-close', async (root) => {
  const created = createMiddleware(root, {})
  await valid(created.middleware)
  const server = http.createServer((request, response) => created.middleware(request, response, () => response.end()))
  const app = { port: await listen(server) } as App
  await closeMiddleware(created)
  await get(app, '/main.js')
  await callback((done) => server.close(done))
})
