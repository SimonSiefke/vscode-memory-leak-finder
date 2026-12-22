import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { nuxt: '4.7.1', vue: '3.5.48' }

const files: Record<string, string> = {
  'package.json': '{ "private": true, "type": "module" }',
  'nuxt.config.js': `export default {
  compatibilityDate: '2026-12-01', telemetry: false, devtools: { enabled: false }, sourcemap: false,
  nitro: { preset: 'node-listener', serveStatic: true },
  routeRules: { '/swr': { swr: 1 }, '/spa': { ssr: false }, '/rule-redirect': { redirect: '/' }, '/rule-proxy/**': { proxy: '/api/**' } },
}`,
  'app/app.vue': '<template><NuxtLayout><NuxtPage /></NuxtLayout></template>',
  'app/error.vue': '<script setup>defineProps({ error: Object })</script><template><p>{{ error.statusCode }}</p></template>',
  'app/layouts/default.vue': '<template><main><slot /></main></template>',
  'app/plugins/provide.js': `export default defineNuxtPlugin((nuxt) => { nuxt.hook('app:rendered', () => {}); return { provide: { hello: () => 'hello' } } })`,
  'app/middleware/guard.js': `export default defineNuxtRouteMiddleware((to) => { if (to.query.redirect) return navigateTo('/'); if (to.query.abort) return abortNavigation() })`,
  'app/composables/state.js': `export const useCounter = () => useState('counter', () => 1)`,
  'app/pages/index.vue': `<script setup>useHead({ title: 'home' }); const { $hello } = useNuxtApp()</script><template><h1>{{ $hello() }}</h1></template>`,
  'app/pages/data.vue': `<script setup>
const { data } = await useFetch('/api/ok')
const { data: other } = await useAsyncData('other', async () => ({ value: 1 }))
const cookie = useCookie('a'); cookie.value = 'b'
const counter = useCounter(); const stop = watch(counter, () => {}); watchEffect(() => counter.value); onUnmounted(stop)
</script><template><p>{{ data.ok }}{{ other.value }}{{ counter }}</p></template>`,
  'app/pages/data-fails.vue': `<script setup>const { error } = await useFetch('/api/throws')</script><template><p>{{ error?.statusCode }}</p></template>`,
  'app/pages/throws.vue': `<script setup>throw new Error('Expected')</script><template><p /></template>`,
  'app/pages/create-error.vue': `<script setup>throw createError({ statusCode: 418, statusMessage: 'teapot' })</script><template><p /></template>`,
  'app/pages/error-boundary.vue': `<script setup>const Fails = () => { throw new Error('Expected') }</script><template><NuxtErrorBoundary><Fails /><template #error>caught</template></NuxtErrorBoundary></template>`,
  'app/pages/redirect.vue': `<script setup>await navigateTo('/')</script><template><p /></template>`,
  'app/pages/guarded.vue': `<script setup>definePageMeta({ middleware: 'guard' })</script><template><p>guarded</p></template>`,
  'app/pages/param/[id].vue': `<script setup>const route = useRoute(); const { data } = await useAsyncData('p' + route.params.id, async () => route.params.id)</script><template><p>{{ data }}</p></template>`,
  'app/pages/swr.vue': '<template><p>swr</p></template>',
  'app/pages/spa.vue': '<template><p>spa</p></template>',
  'app/pages/lazy.vue': `<script setup>const Lazy = defineAsyncComponent(() => Promise.resolve({ render: () => 'lazy' }))</script><template><Suspense><Lazy /></Suspense><Teleport to="body">x</Teleport><ClientOnly>client</ClientOnly></template>`,
  'app/pages/slow.vue': `<script setup>await useAsyncData('slow', () => new Promise((done) => setTimeout(() => done('slow'), 20)))</script><template><p>slow</p></template>`,
  'server/plugins/hooks.js': `export default defineNitroPlugin((nitro) => { nitro.hooks.hook('request', () => {}); nitro.hooks.hook('render:html', (html) => { html.head.push('<meta name="a">') }); nitro.hooks.hook('error', () => {}) })`,
  'server/middleware/context.js': `export default defineEventHandler((event) => { event.context.user = 'user' })`,
  'server/api/ok.js': 'export default defineEventHandler((event) => ({ ok: true, user: event.context.user }))',
  'server/api/throws.js': `export default defineEventHandler(() => { throw new Error('Expected') })`,
  'server/api/create-error.js': `export default defineEventHandler(() => { throw createError({ statusCode: 418 }) })`,
  'server/api/body.post.js':
    'export default defineEventHandler(async (event) => ({ length: JSON.stringify(await readBody(event)).length }))',
  'server/api/unread.post.js': 'export default defineEventHandler(() => ({ ok: true }))',
  'server/api/form.post.js': 'export default defineEventHandler(async (event) => (await readMultipartFormData(event)).length)',
  'server/api/redirect.js': `export default defineEventHandler((event) => sendRedirect(event, '/'))`,
  'server/api/cached.js': `export default defineCachedEventHandler((event) => ({ url: event.path }), { maxAge: 1, swr: true, getKey: () => 'key' })`,
  'server/api/cached-function.js': `const cached = defineCachedFunction(async (id) => ({ id }), { maxAge: 1, name: 'f', getKey: (id) => id })\nexport default defineEventHandler(() => cached('a'))`,
  'server/api/wait-until.js': `export default defineEventHandler((event) => { event.waitUntil(new Promise((done) => setTimeout(done, 1))); return 'ok' })`,
  'server/api/storage.js': `export default defineEventHandler(async () => { const storage = useStorage('test'); await storage.setItem('a', 1); const stop = await storage.watch(() => {}); await stop(); const value = await storage.getItem('a'); await storage.removeItem('a'); return { value } })`,
  'server/api/session.js': `export default defineEventHandler(async (event) => { const session = await useSession(event, { password: 'x'.repeat(32) }); await session.update({ a: 1 }); return session.data })`,
  'server/api/stream.js': `export default defineEventHandler((event) => {
  const endless = getQuery(event).endless !== undefined
  let timer
  return sendStream(event, new ReadableStream({
    start(controller) { let sent = 0; timer = setInterval(() => {
      controller.enqueue(new TextEncoder().encode('data: x\\n\\n'))
      if (++sent === 3 && !endless) { clearInterval(timer); controller.close() }
    }, 2) },
    cancel() { clearInterval(timer) }
  }))
})`,
  'server/api/events.js': `export default defineEventHandler((event) => {
  const stream = createEventStream(event)
  const timer = setInterval(() => stream.push('x'), 2)
  stream.onClosed(async () => { clearInterval(timer); await stream.close() })
  return stream.send()
})`,
  'server/api/internal.js': `export default defineEventHandler((event) => event.$fetch('/api/ok'))`,
  'public/file.txt': 'public',
}

const packagesPath = () => process.argv[3]
const hash = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8)

// Building takes a while, so every measured process uses the same build. It has to be below the installed packages.
export const createFixture = async (name: string, build: boolean): Promise<string> => {
  const target = join(packagesPath(), `fixture-${name}-${hash}`)
  if (existsSync(target)) return target
  const temporary = await mkdtemp(join(packagesPath(), 'building-'))
  try {
    for (const [file, content] of Object.entries(files)) {
      await mkdir(dirname(join(temporary, file)), { recursive: true })
      await writeFile(join(temporary, file), content)
    }
    if (build) {
      const command = join(packagesPath(), 'node_modules/@nuxt/cli/bin/nuxi.mjs')
      const child = spawn(process.execPath, [command, 'build'], {
        cwd: temporary,
        env: { ...process.env, NUXT_TELEMETRY_DISABLED: '1' },
      })
      let output = ''
      child.stdout.on('data', (chunk) => (output += chunk))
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

let port: number
let server: http.Server
export const load = async () => {
  console.error = noop
  console.warn = noop
  Object.assign(process.env, { NODE_ENV: 'production', NUXT_TELEMETRY_DISABLED: '1' })
  const fixture = await createFixture('built', true)
  const output = await import(pathToFileURL(join(fixture, '.output/server/index.mjs')).href)
  server = http.createServer(output.listener ?? output.default)
  port = await listen(server)
}

interface RequestOptions extends http.RequestOptions {
  body?: string
}
const open = async (path: string, { body, ...options }: RequestOptions = {}) => {
  const request = http.request({ host: '127.0.0.1', port, path, agent: false, ...options })
  request.on('error', noop)
  request.end(body)
  const response: http.IncomingMessage = await nextEvent(request, 'response')
  response.on('error', noop)
  return { request, response }
}
const get = async (path: string, status: number, options?: RequestOptions) => {
  const { response } = await open(path, options)
  let text = ''
  response.setEncoding('utf8').on('data', (chunk) => (text += chunk))
  await waitForClose(response)
  if (response.statusCode !== status) throw new Error(`${path} returned ${response.statusCode}\n${text.slice(0, 500)}`)
}

export const scenarios: Record<string, Scenario> = {}
let counter = 0

const json = { 'content-type': 'application/json' }
const requests: Record<string, [path: string, status: number, options?: RequestOptions]> = {
  page: ['/', 200],
  'page-data': ['/data', 200],
  'page-payload': ['/swr/_payload.json', 200],
  'page-data-fails': ['/data-fails', 200],
  'page-throws': ['/throws', 500],
  'page-create-error': ['/create-error', 418],
  'page-error-boundary': ['/error-boundary', 500],
  'page-redirect': ['/redirect', 302],
  'page-middleware': ['/guarded', 200],
  'page-middleware-redirect': ['/guarded?redirect=1', 302],
  'page-middleware-abort': ['/guarded?abort=1', 404],
  'page-param': ['/param/1', 200],
  'page-swr': ['/swr', 200],
  'page-spa': ['/spa', 200],
  'page-lazy': ['/lazy', 200],
  'page-slow': ['/slow', 200],
  'page-head': ['/data', 200, { method: 'HEAD' }],
  'not-found': ['/nope', 404],
  'public-file': ['/file.txt', 200],
  'rule-redirect': ['/rule-redirect', 307],
  'rule-proxy': ['/rule-proxy/ok', 200],
  api: ['/api/ok', 200],
  'api-not-found': ['/api/nope', 404],
  'api-throws': ['/api/throws', 500],
  'api-create-error': ['/api/create-error', 418],
  'api-body': ['/api/body', 200, { method: 'POST', body: '{"a":1}', headers: json }],
  'api-body-invalid': ['/api/body', 400, { method: 'POST', body: '{', headers: json }],
  'api-unread-body': ['/api/unread', 200, { method: 'POST', body: 'x'.repeat(200_000) }],
  'api-form': [
    '/api/form',
    200,
    {
      method: 'POST',
      body: '--b\r\ncontent-disposition: form-data; name="a"\r\n\r\nx\r\n--b--\r\n',
      headers: { 'content-type': 'multipart/form-data; boundary=b' },
    },
  ],
  'api-redirect': ['/api/redirect', 302],
  'api-cached': ['/api/cached', 200],
  'api-cached-function': ['/api/cached-function', 200],
  'api-wait-until': ['/api/wait-until', 200],
  'api-storage': ['/api/storage', 200],
  'api-session': ['/api/session', 200],
  'api-stream': ['/api/stream', 200],
  'api-internal-fetch': ['/api/internal', 200],
}
for (const [name, [path, status, options]] of Object.entries(requests))
  scenarios[`request-${name}`] = { run: () => get(path, status, options) }
scenarios['request-param-unique'] = { run: () => get(`/param/${++counter}`, 200) }
scenarios['request-not-found-unique'] = { run: () => get(`/nope/${++counter}`, 404) }

for (const [name, path] of Object.entries({ stream: '/api/stream?endless', events: '/api/events' })) {
  scenarios[`abort-${name}`] = {
    async run() {
      const { request, response } = await open(path)
      await nextEvent(response, 'data')
      request.destroy()
      await waitForClose(response)
    },
  }
}
scenarios['abort-slow-page'] = {
  async run() {
    const request = http.get({ host: '127.0.0.1', port, path: '/slow', agent: false })
    request.on('error', noop)
    await nextEvent(server, 'request')
    request.destroy()
    await waitForClose(request)
  },
}
scenarios['abort-upload'] = {
  async run() {
    const headers = { ...json, 'content-length': 1000 }
    const request = http.request({ host: '127.0.0.1', port, path: '/api/body', method: 'POST', agent: false, headers })
    request.on('error', noop)
    request.write('x')
    await nextEvent(server, 'request')
    request.destroy()
    await waitForClose(request)
  },
}
