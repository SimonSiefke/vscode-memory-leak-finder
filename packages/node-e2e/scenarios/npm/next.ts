import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { next: '16.5.3', react: '19.3.1', 'react-dom': '19.3.1' }

const files: Record<string, string> = {
  'package.json': '{ "private": true }',
  'next.config.js': `module.exports = { devIndicators: false, logging: false, experimental: { validateRSCRequestHeaders: false }, turbopack: { root: require('node:path').join(__dirname, '..') } }`,
  // The middleware of Next.js is called proxy since version 16.
  'proxy.js': `import { NextResponse } from 'next/server'
export function proxy(request) {
  const { pathname } = request.nextUrl
  if (pathname === '/proxy-redirect') return NextResponse.redirect(new URL('/', request.url))
  if (pathname === '/proxy-rewrite') return NextResponse.rewrite(new URL('/', request.url))
  if (pathname === '/proxy-respond') return new NextResponse('proxy')
  if (pathname === '/proxy-throws') throw new Error('Expected')
  const response = NextResponse.next()
  response.headers.set('x-proxy', '1')
  return response
}
export const config = { matcher: ['/proxy-next', '/proxy-redirect', '/proxy-rewrite', '/proxy-respond', '/proxy-throws'] }`,
  'app/layout.js': 'export default ({ children }) => <html><body>{children}</body></html>',
  'app/page.js': 'export default () => <h1>home</h1>',
  'app/proxy-next/page.js': `export const dynamic = 'force-dynamic'\nexport default () => <h1>next</h1>`,
  'app/not-found.js': 'export default () => <p>missing</p>',
  'app/dynamic/page.js': `import { cookies, headers } from 'next/headers'
import { Counter } from './counter'
export default async () => { await headers(); (await cookies()).get('a'); return <Counter start={1} /> }
export const generateMetadata = async () => ({ title: 'dynamic' })`,
  'app/dynamic/counter.js': `'use client'\nimport { useState } from 'react'\nexport const Counter = ({ start }) => { const [value, set] = useState(start); return <button onClick={() => set(value + 1)}>{value}</button> }`,
  'app/stream/page.js': `import { Suspense } from 'react'
import { connection } from 'next/server'
const Slow = async () => { await new Promise((done) => setTimeout(done, 20)); return <p>{'x'.repeat(100000)}</p> }
export default async () => { await connection(); return <Suspense fallback={<p>wait</p>}><Slow /></Suspense> }`,
  'app/stream-throws/page.js': `import { Suspense } from 'react'
import { connection } from 'next/server'
const Slow = async () => { await new Promise((done) => setTimeout(done, 5)); throw new Error('Expected') }
export default async () => { await connection(); return <Suspense fallback={<p>wait</p>}><Slow /></Suspense> }`,
  'app/throws/page.js': `export const dynamic = 'force-dynamic'\nexport default () => { throw new Error('Expected') }`,
  'app/caught/page.js': `export const dynamic = 'force-dynamic'\nexport default () => { throw new Error('Expected') }`,
  'app/caught/error.js': `'use client'\nexport default () => <p>caught</p>`,
  'app/redirect/page.js': `import { redirect } from 'next/navigation'\nexport const dynamic = 'force-dynamic'\nexport default () => redirect('/')`,
  'app/gone/page.js': `import { notFound } from 'next/navigation'\nexport const dynamic = 'force-dynamic'\nexport default () => notFound()`,
  'app/param/[id]/page.js': `export const dynamic = 'force-dynamic'\nexport default async ({ params }) => <p>{(await params).id}</p>`,
  'app/static/[id]/page.js': `export const revalidate = 1\nexport const generateStaticParams = () => [{ id: 'a' }]\nexport default async ({ params }) => <p>{(await params).id}</p>`,
  'app/after/page.js': `import { after, connection } from 'next/server'
export default async () => { await connection(); after(async () => { await null; globalThis.afterDone?.() }); return <p>after</p> }`,
  'app/after-throws/route.js': `import { after } from 'next/server'\nexport const GET = () => { after(() => { throw new Error('Expected') }); return new Response('ok') }`,
  'app/fetch/page.js': `export default async () => {
  const load = async (path, options) => (await fetch('http://127.0.0.1:' + process.env.ORIGIN_PORT + path, options)).text()
  return <p>{await load('/a', { cache: 'no-store' })}{await load('/a', { cache: 'no-store' })}{await load('/b', { next: { revalidate: 1, tags: ['b'] } })}</p>
}
export const dynamic = 'force-dynamic'`,
  'app/cache/page.js': `import { unstable_cache } from 'next/cache'
import { cache } from 'react'
const memo = cache(async (id) => id)
const cached = unstable_cache(async (id) => ({ id }), ['key'], { revalidate: 1, tags: ['x'] })
export const dynamic = 'force-dynamic'
export default async () => <p>{(await cached('a')).id}{await memo('a')}{await memo('a')}</p>`,
  'app/revalidate/route.js': `import { revalidatePath, revalidateTag } from 'next/cache'\nexport const GET = () => { revalidatePath('/static/a'); revalidateTag('x', 'max'); return new Response('ok') }`,
  'app/action/page.js': `import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
export const dynamic = 'force-dynamic'
export default () => {
  async function ok(form) { 'use server'; (await cookies()).set('a', String(form.get('name'))) }
  async function fails() { 'use server'; throw new Error('Expected') }
  async function redirects() { 'use server'; redirect('/') }
  return <><form id="ok" action={ok}><input name="name" /></form><form id="fails" action={fails} /><form id="redirects" action={redirects} /></>
}`,
  'app/api/route.js': `export const GET = () => Response.json({ ok: true })
export const POST = async (request) => Response.json({ length: (await request.text()).length })
export const PUT = () => new Response(null, { status: 204 })
export const PATCH = () => { throw new Error('Expected') }
export const dynamic = 'force-dynamic'`,
  'app/api/edited/route.js': `export const GET = () => new Response('')`,
  'app/api/stream/route.js': `export const dynamic = 'force-dynamic'
export const GET = (request) => {
  const endless = new URL(request.url).searchParams.has('endless')
  let timer
  return new Response(new ReadableStream({
    start(controller) { let sent = 0; timer = setInterval(() => {
      controller.enqueue(new TextEncoder().encode('data: x\\n\\n'))
      if (++sent === 3 && !endless) { clearInterval(timer); controller.close() }
    }, 2) },
    cancel() { clearInterval(timer) }
  }), { headers: { 'content-type': 'text/event-stream' } })
}`,
  'app/api/signal/route.js': `export const dynamic = 'force-dynamic'
export const GET = (request) => new Promise((done) => request.signal.addEventListener('abort', () => { globalThis.signalAborted?.(); done(new Response('aborted')) }))`,
  'app/api/edge/route.js': `export const runtime = 'edge'\nexport const GET = () => new Response('edge')`,
  'pages/legacy.js': `export default ({ value }) => <p>{value}</p>\nexport const getServerSideProps = async () => ({ props: { value: 'legacy' } })`,
  'pages/legacy-throws.js': `export default () => <p />\nexport const getServerSideProps = async () => { throw new Error('Expected') }`,
  'pages/legacy-static/[id].js': `export default ({ id }) => <p>{id}</p>
export const getStaticPaths = () => ({ paths: [], fallback: 'blocking' })
export const getStaticProps = ({ params }) => ({ props: params, revalidate: 1 })`,
  'pages/api/legacy.js': `export default (request, response) => response.status(200).json({ body: request.body })`,
  'pages/api/legacy-stream.js': `export default (request, response) => { response.write('x'); const timer = setInterval(() => response.write('x'), 2); response.on('close', () => clearInterval(timer)) }`,
  'public/image.svg': '<svg xmlns="http://www.w3.org/2000/svg" />',
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

const packagesPath = () => process.argv[3]
const hash = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 8)
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production', ORIGIN_PORT: '1' }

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
    await writeFile(join(temporary, 'public/image.png'), png)
    if (build) {
      const child = spawn(process.execPath, [join(packagesPath(), 'node_modules/next/dist/bin/next'), 'build'], {
        cwd: temporary,
        env: env as any,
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

let next: any
let port: number
let server: http.Server
let origin: http.Server

export const loadNext = async (importPackage: (name: string) => Promise<any>, mode: 'production' | 'development') => {
  // Next.js reads these when it is imported.
  Object.assign(process.env, { NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: mode })
  console.error = noop
  console.warn = noop
  next = (await importPackage('next')).default
}

export const start = async (dir: string, dev: boolean) => {
  let handler: any
  const server = http.createServer((request, response) => handler(request, response))
  const port = await listen(server)
  const app = next({ dev, dir, hostname: '127.0.0.1', port, httpServer: server, quiet: true })
  await app.prepare()
  handler = app.getRequestHandler()
  const stop = async () => {
    await app.close()
    server.close()
    server.closeAllConnections()
    await waitForClose(server)
  }
  return { app, server, port, stop }
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  const dir = await createFixture('built', true)
  await loadNext(importPackage, 'production')
  origin = http.createServer((_, response) => response.end('origin'))
  process.env.ORIGIN_PORT = String(await listen(origin))
  ;({ port, server } = await start(dir, false))
}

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
export const read = async (path: string, status: number, options?: RequestOptions, targetPort?: number) => {
  const { response } = await open(path, options, targetPort)
  let text = ''
  response.setEncoding('utf8').on('data', (chunk) => (text += chunk))
  await waitForClose(response)
  if (response.statusCode !== status) throw new Error(`${path} returned ${response.statusCode}\n${text.slice(0, 500)}`)
  return text
}

export const scenarios: Record<string, Scenario> = {}
let counter = 0

const requests: Record<string, [path: string, status: number, options?: RequestOptions]> = {
  static: ['/', 200],
  'static-data': ['/', 200, { headers: { rsc: '1' } }],
  'static-prefetch': ['/', 200, { headers: { rsc: '1', 'next-router-prefetch': '1' } }],
  'dynamic-page': ['/dynamic', 200],
  'dynamic-data': ['/dynamic', 200, { headers: { rsc: '1' } }],
  'dynamic-head': ['/dynamic', 200, { method: 'HEAD' }],
  stream: ['/stream', 200],
  'stream-throws': ['/stream-throws', 200],
  throws: ['/throws', 500],
  caught: ['/caught', 500],
  redirect: ['/redirect', 307],
  'not-found': ['/nope', 404],
  'not-found-call': ['/gone', 404],
  after: ['/after', 200],
  'after-throws': ['/after-throws', 200],
  fetch: ['/fetch', 200],
  cache: ['/cache', 200],
  revalidate: ['/revalidate', 200],
  isr: ['/static/a', 200],
  route: ['/api', 200],
  'route-post': ['/api', 200, { method: 'POST', body: 'x'.repeat(200_000) }],
  'route-put-unread-body': ['/api', 204, { method: 'PUT', body: 'x'.repeat(200_000) }],
  'route-throws': ['/api', 500, { method: 'PATCH' }],
  'route-method-not-allowed': ['/api', 405, { method: 'DELETE' }],
  'route-stream': ['/api/stream', 200],
  'route-edge': ['/api/edge', 200],
  'proxy-next': ['/proxy-next', 200],
  'proxy-redirect': ['/proxy-redirect', 307],
  'proxy-rewrite': ['/proxy-rewrite', 200],
  'proxy-respond': ['/proxy-respond', 200],
  'proxy-throws': ['/proxy-throws', 500],
  'public-file': ['/image.svg', 200],
  'public-missing': ['/nope.png', 404],
  image: ['/_next/image?url=%2Fimage.png&w=64&q=75', 200],
  'image-invalid': ['/_next/image?url=%2Fnope.png&w=64&q=75', 404],
  'pages-server-props': ['/legacy', 200],
  'pages-throws': ['/legacy-throws', 500],
  'pages-static': ['/legacy-static/a', 200],
  'pages-api': ['/api/legacy', 200, { method: 'POST', body: '{"a":1}', headers: { 'content-type': 'application/json' } }],
  'malformed-url': ['/%E0%A4%A', 404],
}
for (const [name, [path, status, options]] of Object.entries(requests)) {
  scenarios[`request-${name}`] = { run: async () => void (await read(path, status, options)) }
}
for (const [name, prefix] of Object.entries({ dynamic: '/param/', isr: '/static/', pages: '/legacy-static/' })) {
  scenarios[`request-unique-${name}`] = { run: async () => void (await read(`${prefix}${++counter}`, 200)) }
}

const createForm = (fields: Record<string, string>) => {
  const boundary = 'boundary'
  const parts = Object.entries(fields).map(
    ([key, value]) => `--${boundary}\r\ncontent-disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
  )
  return { body: `${parts.join('')}--${boundary}--\r\n`, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}
for (const [id, status] of Object.entries({ ok: 200, fails: 500, redirects: 303 })) {
  let fields: Record<string, string>
  scenarios[`action-${id}`] = {
    async setup() {
      const html = await read('/action', 200)
      const form = html.slice(html.indexOf(`id="${id}"`), html.indexOf('</form>', html.indexOf(`id="${id}"`)))
      const names = [...form.matchAll(/name="(\$ACTION[^"]+)"(?: value="([^"]*)")?/g)]
      fields = Object.fromEntries(names.map(([, name, value = '']) => [name, value.replaceAll('&quot;', '"')]))
    },
    async run() {
      const { body, headers } = createForm({ ...fields, name: 'a' })
      await read('/action', status, { method: 'POST', body, headers: { ...headers, origin: `http://127.0.0.1:${port}` } })
    },
  }
}
scenarios['action-unknown'] = {
  run: async () =>
    void (await read('/action', 409, {
      method: 'POST',
      body: '[]',
      headers: { 'next-action': '0'.repeat(42), 'content-type': 'text/plain' },
    })),
}

for (const [name, path] of Object.entries({
  'streamed-page': '/stream',
  'streamed-route': '/api/stream?endless',
  'pages-api': '/api/legacy-stream',
})) {
  scenarios[`abort-${name}`] = {
    async run() {
      const { request, response } = await open(path)
      await nextEvent(response, 'data')
      request.destroy()
      await waitForClose(response)
    },
  }
}
scenarios['abort-request-signal'] = {
  async run() {
    const aborted = new Promise<void>((done) => ((globalThis as any).signalAborted = done))
    const request = http.get({ host: '127.0.0.1', port, path: '/api/signal', agent: false })
    request.on('error', noop)
    await nextEvent(server, 'request')
    await delay(20)
    request.destroy()
    await aborted
  },
}
scenarios['abort-before-response'] = {
  async run() {
    const request = http.get({ host: '127.0.0.1', port, path: '/stream', agent: false })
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
      headers: { 'content-length': 1000 },
    })
    request.on('error', noop)
    request.write('x')
    await nextEvent(server, 'request')
    request.destroy()
    await waitForClose(request)
  },
}
scenarios['after-callback'] = {
  async run() {
    const finished = new Promise<void>((done) => ((globalThis as any).afterDone = done))
    await read('/after', 200)
    await finished
  },
}
