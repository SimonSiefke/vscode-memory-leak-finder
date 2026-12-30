import http from 'node:http'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { listen, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = {
  '@sveltejs/kit': '3.6.0',
  '@sveltejs/vite-plugin-svelte': '7.4.0',
  svelte: '5.63.0',
  vite: '8.4.5',
}

const files: Record<string, string> = {
  'package.json': '{ "private": true, "type": "module" }',
  'vite.config.js': `import { sveltekit } from '@sveltejs/kit/vite'
export default { logLevel: 'silent', plugins: [sveltekit({ experimental: { remoteFunctions: true }, compilerOptions: { experimental: { async: true } } })] }`,
  'src/app.html': '<!doctype html><head>%sveltekit.head%</head><body>%sveltekit.body%</body>',
  'src/hooks.server.js': `export const handle = async ({ event, resolve }) => {
  event.locals.user = 'user'
  if (event.url.pathname === '/hook-throws') throw new Error('Expected')
  return resolve(event, { transformPageChunk: ({ html }) => html })
}
export const handleError = () => ({ message: 'failed' })
export const handleFetch = ({ request, fetch }) => fetch(request)`,
  'src/routes/+layout.server.js': `export const load = ({ locals, cookies }) => { cookies.set('a', 'b', { path: '/' }); return { user: locals.user } }`,
  'src/routes/+layout.svelte': '<script>let { children, data } = $props()</script><nav>{data.user}</nav>{@render children()}',
  'src/routes/+error.svelte': `<script>import { page } from '$app/state'</script>{page.status}`,
  'src/routes/+page.svelte': '<svelte:head><title>x</title></svelte:head><h1>home</h1>',
  'src/routes/load/+page.js': 'export const load = async ({ data, parent }) => ({ ...data, parent: await parent() })',
  'src/routes/load/+page.server.js': `export const load = async ({ fetch, setHeaders }) => { setHeaders({ 'x-a': 'b' }); return { value: await (await fetch('/api')).json() } }`,
  'src/routes/load/+page.svelte': '<script>let { data } = $props()</script>{data.value.ok}',
  'src/routes/stream/+page.server.js': `export const load = ({ url }) => ({
  slow: new Promise((done, fail) => setTimeout(() => (url.searchParams.has('fail') ? fail(new Error('Expected')) : done('x'.repeat(100000))), 20)) })`,
  'src/routes/stream/+page.svelte':
    '<script>let { data } = $props()</script>{#await data.slow}wait{:then value}{value.length}{:catch}failed{/await}',
  'src/routes/error/+page.server.js': `import { error } from '@sveltejs/kit'\nexport const load = () => error(418, 'teapot')`,
  'src/routes/error/+page.svelte': 'x',
  'src/routes/throws/+page.server.js': `export const load = () => { throw new Error('Expected') }`,
  'src/routes/throws/+page.svelte': 'x',
  'src/routes/render-throws/+page.svelte': `<script>throw new Error('Expected')</script>`,
  'src/routes/redirect/+page.server.js': `import { redirect } from '@sveltejs/kit'\nexport const load = () => redirect(303, '/')`,
  'src/routes/redirect/+page.svelte': 'x',
  'src/routes/param/[id]/+page.server.js': 'export const load = ({ params }) => params',
  'src/routes/param/[id]/+page.svelte': '<script>let { data } = $props()</script>{data.id}',
  'src/routes/form/+page.server.js': `import { fail, redirect } from '@sveltejs/kit'
export const actions = {
  ok: async ({ request }) => ({ name: (await request.formData()).get('name') }),
  fail: async () => fail(400, { wrong: true }),
  throws: async () => { throw new Error('Expected') },
  redirect: async () => redirect(303, '/')
}`,
  'src/routes/form/+page.svelte': `<script>import { enhance } from '$app/forms'; let { form } = $props()</script><form method="POST" use:enhance>{form?.name}</form>`,
  'src/routes/api/+server.js': `import { json } from '@sveltejs/kit'
export const GET = () => json({ ok: true })
export const POST = async ({ request }) => json({ length: (await request.text()).length })
export const PUT = () => new Response(null, { status: 204 })`,
  'src/routes/api/stream/+server.js': `export const GET = ({ url }) => {
  let timer
  return new Response(new ReadableStream({
    start(controller) { let sent = 0; timer = setInterval(() => {
      controller.enqueue(new TextEncoder().encode('data: x\\n\\n'))
      if (++sent === 3 && !url.searchParams.has('endless')) { clearInterval(timer); controller.close() }
    }, 2) },
    cancel() { clearInterval(timer) }
  }), { headers: { 'content-type': 'text/event-stream' } })
}`,
  'src/routes/remote/data.remote.js': `import { query } from '$app/server'
export const value = query(async () => 'value')
export const batched = query.batch('unchecked', async (ids) => (id) => id)
export const live = query.live(async function* () { for (let i = 0; ; i++) { yield i; await new Promise((done) => setTimeout(done, 2)) } })`,
  'src/routes/remote/+page.svelte': `<script>import { value, batched } from './data.remote.js'</script>{await value()}{await batched('a')}{await batched('b')}`,
  'src/routes/remote-live/+page.svelte': `<script>import { live } from '../remote/data.remote.js'</script>{await live()}`,
}

const packagesPath = () => process.argv[3]
const hash = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8)
const builtFixture = () => join(packagesPath(), `fixture-built-${hash}`)

// Building takes a while, so every measured process uses the same build. It has to be below the installed packages.
const createFixture = async (name: string, build: boolean): Promise<string> => {
  const target = join(packagesPath(), `fixture-${name}-${hash}`)
  if (existsSync(target)) return target
  const temporary = await mkdtemp(join(packagesPath(), 'building-'))
  try {
    for (const [file, content] of Object.entries(files)) {
      await mkdir(dirname(join(temporary, file)), { recursive: true })
      await writeFile(join(temporary, file), content)
    }
    if (build) {
      const vite = join(packagesPath(), 'node_modules/vite/bin/vite.js')
      const child = spawn(process.execPath, [vite, 'build'], { cwd: temporary, stdio: ['ignore', 'ignore', 'pipe'] })
      let output = ''
      child.stderr.on('data', (chunk) => (output += chunk))
      const code = await nextEvent(child, 'close')
      if (code) throw new Error(`The build failed\n${output}`)
    }
    await rename(temporary, target).catch((error) => {
      if (!existsSync(target)) throw error
    })
    return target
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

let vite: any
let sveltekit: any
let node: any
let kit: any
let app: any
let port: number
let server: http.Server
const clientAddress = { getClientAddress: () => '127.0.0.1' }

export const load = async (importPackage: (name: string) => Promise<any>) => {
  console.error = noop
  vite = await importPackage('vite')
  node = await importPackage('@sveltejs/kit/node')
  ;({ sveltekit } = await importPackage('@sveltejs/kit/vite'))
  const fixture = await createFixture('built', true)
  const output = join(fixture, '.svelte-kit/output/server')
  kit = await import(pathToFileURL(join(output, 'index.js')).href)
  const { manifest } = await import(pathToFileURL(join(output, 'manifest.js')).href)
  app = new kit.Server(manifest)
  await app.init({ env: {} })
  server = http.createServer(async (request, response) => {
    const { port } = server.address() as AddressInfo
    node.setResponse(response, await app.respond(node.getRequest({ request, response, base: `http://127.0.0.1:${port}` }), clientAddress))
  })
  port = await listen(server)
}

export const scenarios: Record<string, Scenario> = {}

interface RequestOptions extends http.RequestOptions {
  body?: string
}

const open = async (path: string, { body, ...options }: RequestOptions = {}, targetPort = port) => {
  const request = http.request({ host: '127.0.0.1', port: targetPort, path, agent: false, ...options })
  request.on('error', noop)
  request.end(body)
  const response: http.IncomingMessage = await nextEvent(request, 'response')
  response.on('error', noop)
  return { request, response }
}
const get = async (path: string, status: number, options?: RequestOptions, targetPort?: number) => {
  const { response } = await open(path, options, targetPort)
  await waitForClose(response.resume())
  if (response.statusCode !== status) throw new Error(`${path} returned ${response.statusCode}`)
}

const form = (body: string, headers: object = {}): RequestOptions => ({
  method: 'POST',
  body,
  headers: { accept: 'text/html', 'content-type': 'application/x-www-form-urlencoded', ...headers },
})
const sameOrigin = () => ({ origin: `http://127.0.0.1:${port}` })
const requests: Record<string, [path: string, status: number, options?: () => RequestOptions]> = {
  page: ['/', 200],
  'page-load': ['/load', 200],
  'page-data': ['/load/__data.json', 200],
  'page-stream': ['/stream', 200],
  'page-stream-fails': ['/stream?fail', 200],
  'page-stream-data': ['/stream/__data.json', 200],
  'page-param': ['/param/1', 200],
  'page-head': ['/load', 200, () => ({ method: 'HEAD' })],
  'not-found': ['/nope', 404],
  error: ['/error', 418],
  throws: ['/throws', 500],
  'render-throws': ['/render-throws', 500],
  'hook-throws': ['/hook-throws', 500],
  redirect: ['/redirect', 303],
  'malformed-url': ['/%E0%A4%A', 400],
  action: ['/form?/ok', 200, () => form('name=a', sameOrigin())],
  'action-json': ['/form?/ok', 200, () => form('name=a', { ...sameOrigin(), accept: 'application/json', 'x-sveltekit-action': 'true' })],
  'action-fail': ['/form?/fail', 400, () => form('name=a', sameOrigin())],
  'action-throws': ['/form?/throws', 500, () => form('name=a', sameOrigin())],
  'action-redirect': ['/form?/redirect', 303, () => form('name=a', sameOrigin())],
  'action-missing': ['/form?/nope', 404, () => form('name=a', sameOrigin())],
  'action-cross-origin': ['/form?/ok', 403, () => form('name=a', { origin: 'http://example.com' })],
  endpoint: ['/api', 200],
  'endpoint-post': [
    '/api',
    200,
    () => ({ method: 'POST', body: 'x'.repeat(200_000), headers: { 'content-type': 'text/plain', ...sameOrigin() } }),
  ],
  'endpoint-put-unread-body': ['/api', 204, () => ({ method: 'PUT', body: 'x'.repeat(200_000), headers: sameOrigin() })],
  'endpoint-method-not-allowed': ['/api', 405, () => ({ method: 'DELETE', headers: sameOrigin() })],
  'endpoint-stream': ['/api/stream', 200],
  'remote-query': ['/remote', 200],
  'remote-live-query': ['/remote-live', 200],
}
for (const [name, [path, status, options]] of Object.entries(requests)) {
  scenarios[`request-${name}`] = { run: () => get(path, status, options?.()) }
}
scenarios['request-param-unique'] = { run: () => get(`/param/${++counter}`, 200) }
let counter = 0

const aborts: Record<string, [string, RequestOptions?]> = {
  'streamed-page': ['/stream'],
  'streamed-data': ['/stream/__data.json'],
  'streamed-endpoint': ['/api/stream?endless'],
}
for (const [name, [path, options]] of Object.entries(aborts)) {
  scenarios[`abort-${name}`] = {
    async run() {
      const { request, response } = await open(path, options)
      await nextEvent(response, 'data')
      request.destroy()
      await waitForClose(response)
    },
  }
}
scenarios['abort-before-response'] = {
  async run() {
    const request = http.get({ host: '127.0.0.1', port, path: '/load', agent: false })
    request.on('error', noop)
    await nextEvent(server, 'request')
    request.destroy()
    await waitForClose(request)
  },
}
scenarios['abort-upload'] = {
  async run() {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path: '/api',
      method: 'POST',
      agent: false,
      headers: { 'content-length': 1000, 'content-type': 'text/plain', ...sameOrigin() },
    })
    request.on('error', noop)
    request.write('x')
    await nextEvent(server, 'request')
    request.destroy()
    await waitForClose(request)
  },
}

const respond = (path: string, init?: RequestInit) => app.respond(new Request(`http://localhost${path}`, init), clientAddress)
scenarios['respond-long-lived-signal'] = {
  run: async () => void (await (await respond('/load', { signal: longLivedSignal })).text()),
}
scenarios['respond-cancel-body'] = {
  run: async () => (await respond('/stream')).body.cancel(),
}
scenarios['respond-stop-reading'] = {
  async run() {
    for await (const chunk of (await respond('/stream')).body) if (chunk.length) break
  },
}
scenarios['server-create-init'] = {
  async run() {
    const { manifest } = await import(pathToFileURL(join(builtFixture(), '.svelte-kit/output/server/manifest.js')).href)
    const other = new kit.Server(manifest)
    await other.init({ env: {} })
    await (await other.respond(new Request('http://localhost/'), clientAddress)).text()
  },
}

const createDevServer = async (name: string) => {
  const root = await createFixture(name, false)
  const dev = await vite.createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [sveltekit({ compilerOptions: { runes: true } })],
    server: { host: '127.0.0.1', port: 0 },
  })
  await Promise.all([nextEvent(dev.watcher, 'ready'), dev.listen()])
  return { root, dev, devPort: () => (dev.httpServer.address() as AddressInfo).port }
}
type DevServer = Awaited<ReturnType<typeof createDevServer>>
const edit = async ({ dev, root }: DevServer, file: string, content: string) => {
  // The file watcher of Vite ignores changes that follow within 50 ms.
  await delay(60)
  const changed = nextEvent(dev.watcher, 'change')
  await writeFile(join(root, file), content)
  await changed
}
const withDev = (name: string, run: (server: DevServer) => Promise<unknown>) => {
  let current: DevServer
  scenarios[name] = {
    async setup() {
      current = await createDevServer(name)
      await get('/', 200, {}, current.devPort())
    },
    run: () => run(current),
    teardown: () => current.dev.close(),
  }
}
withDev('dev-page', ({ devPort }) => get('/', 200, {}, devPort()))
withDev('dev-throws', ({ devPort }) => get('/throws', 500, {}, devPort()))
withDev('dev-edit-page', async (server) => {
  await edit(server, 'src/routes/+page.svelte', `<h1>${++counter}</h1>`)
  await get('/', 200, {}, server.devPort())
})
withDev('dev-edit-server-load', async (server) => {
  await edit(server, 'src/routes/param/[id]/+page.server.js', `export const load = ({ params }) => ({ ...params, x: ${++counter} })`)
  await get('/param/1', 200, {}, server.devPort())
})
withDev('dev-edit-hooks', async (server) => {
  await edit(server, 'src/hooks.server.js', `${files['src/hooks.server.js']}\n// ${++counter}`)
  await get('/', 200, {}, server.devPort())
})
withDev('dev-restart', async ({ dev, devPort }) => {
  await dev.restart()
  await get('/', 200, {}, devPort())
})
scenarios['dev-create-close'] = {
  async run() {
    const { dev, devPort } = await createDevServer('dev-create-close')
    await get('/', 200, {}, devPort())
    await dev.close()
  },
}
