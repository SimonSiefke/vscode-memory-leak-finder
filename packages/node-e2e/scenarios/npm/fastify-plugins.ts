import { mkdirSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { Readable } from 'node:stream'
import { gzipSync } from 'node:zlib'
import type { Scenario } from '../../src/types.ts'
import { endless, exchange, type Request } from './shared-http/exchange.ts'

export const packages = {
  fastify: '5.12.10',
  '@fastify/compress': '9.4.2',
  '@fastify/cookie': '11.1.6',
  '@fastify/rate-limit': '11.3.1',
  '@fastify/session': '11.2.2',
  '@fastify/static': '11.0.0',
}

let Fastify: any
let app: any
const plugins: Record<string, any> = {}
const secret = 'a-secret-with-more-than-32-characters'

const createApp = async (compress: object = {}) => {
  const instance = Fastify()
  await instance.register(plugins.cookie, { secret })
  await instance.register(async (child: any) => {
    await child.register(plugins.static, { root: process.cwd() + '/fastify-static', prefix: '/static/', list: true, index: false })
    child.get('/send-file', (_: any, reply: any) => reply.sendFile('small.txt'))
    child.get('/download', (_: any, reply: any) => reply.download('small.txt', 'other.txt'))
    child.get('/send-file-missing', (_: any, reply: any) => reply.sendFile('missing.txt'))
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.static, {
      root: process.cwd() + '/fastify-static',
      prefix: '/no-wildcard/',
      wildcard: false,
      decorateReply: false,
    })
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.compress, { threshold: 1, encodings: ['zstd', 'br', 'gzip', 'deflate'], ...compress })
    child.get('/text', async (_: any, reply: any) => reply.type('text/plain').send('x'.repeat(10_000)))
    child.get('/json', async () => ({ a: 'x'.repeat(10_000) }))
    child.get('/stream', (_: any, reply: any) => reply.type('text/plain').send(Readable.from(['a'.repeat(1000), 'b'])))
    child.get('/web-stream', (_: any, reply: any) => reply.type('text/plain').send(new Blob(['a'.repeat(1000)]).stream()))
    child.get('/endless', (_: any, reply: any) => reply.type('text/plain').send(endless()))
    child.get('/reply-compress', (_: any, reply: any) => reply.type('text/plain').compress(Readable.from(['a'.repeat(1000)])))
    child.get('/stream-error', (_: any, reply: any) => {
      const stream = new Readable({ read() {} })
      reply.type('text/plain').send(stream)
      stream.destroy(new Error('stream'))
    })
    child.post('/decompress', async (request: any) => ({ a: request.body.a }))
  })
  await instance.register(async (child: any) => {
    child.get('/cookie', async (request: any, reply: any) => {
      reply.setCookie('a', 'b', { signed: true, path: '/' }).setCookie('c', 'd').clearCookie('e')
      return { valid: request.cookies.a && request.unsignCookie(request.cookies.a).valid }
    })
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.session, { secret, cookie: { secure: false }, saveUninitialized: false })
    child.get('/session', async (request: any) => {
      request.session.set('user', { id: 1 })
      return {}
    })
    child.get('/session-destroy', async (request: any) => {
      request.session.set('user', { id: 1 })
      await request.session.save()
      await request.session.destroy()
      return {}
    })
    child.get('/session-regenerate-destroy', async (request: any) => {
      request.session.set('user', { id: 1 })
      await request.session.regenerate(['user'])
      await request.session.destroy()
      return {}
    })
    child.get('/session-uninitialized', async () => ({}))
    child.get('/session-reload', async (request: any) => {
      await request.session.save()
      await request.session.reload()
      await request.session.destroy()
      return {}
    })
    child.get('/session-touch', async (request: any) => {
      request.session.touch()
      request.session.options({ maxAge: 1000 })
      await request.session.destroy()
      return {}
    })
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.rateLimit, { max: 1_000_000, timeWindow: 1000 })
    child.get('/limited', async () => ({}))
    child.get('/limited-group', { config: { rateLimit: { max: 1_000_000, groupId: 'group' } } }, async () => ({}))
    const check = child.createRateLimit({ max: 1_000_000 })
    child.get('/limited-manually', { config: { rateLimit: false } }, async (request: any) => ({ ...(await check(request)) }))
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.rateLimit, { max: 0, timeWindow: 1000, onExceeded: () => {} })
    child.get('/exceeded', async () => ({}))
  })
  await instance.register(async (child: any) => {
    await child.register(plugins.rateLimit, { max: 0, timeWindow: 1000, ban: 0, onBanReach: () => {} })
    child.get('/banned', async () => ({}))
  })
  return instance
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Fastify } = await importPackage('fastify'))
  for (const name of ['compress', 'cookie', 'rate-limit', 'session', 'static']) {
    plugins[name === 'rate-limit' ? 'rateLimit' : name] = (await importPackage(`@fastify/${name}`)).default
  }
  mkdirSync('fastify-static', { recursive: true })
  writeFileSync('fastify-static/small.txt', 'x'.repeat(1000))
  writeFileSync('fastify-static/large.txt', 'x'.repeat(20_000_000))
  app = await createApp()
  await app.listen({ port: 0, host: '127.0.0.1' })
}

export const scenarios: Record<string, Scenario> = {}
const requests: Record<string, [path: string, request?: Request]> = {
  static: ['/static/small.txt'],
  'static-no-wildcard': ['/no-wildcard/small.txt'],
  'static-head': ['/static/small.txt', { method: 'HEAD' }],
  'static-range': ['/static/small.txt', { headers: { Range: 'bytes=0-9' }, status: 206 }],
  'static-range-multiple': ['/static/small.txt', { headers: { Range: 'bytes=0-9,20-29' } }],
  'static-range-invalid': ['/static/small.txt', { headers: { Range: 'bytes=5000-6000' }, status: 416 }],
  'static-not-modified': ['/static/small.txt', { headers: { 'If-Modified-Since': 'Fri, 01 Jan 2100 00:00:00 GMT' }, status: 304 }],
  'static-missing': ['/static/missing.txt', { status: 404 }],
  'static-directory-list': ['/static/'],
  'static-large': ['/static/large.txt'],
  'static-large-cut-off': ['/static/large.txt', { ending: 'during-reply' }],
  'static-large-reset': ['/static/large.txt', { ending: 'reset-reply' }],
  'static-cut-before-reply': ['/static/large.txt', { ending: 'during-handler' }],
  'send-file': ['/send-file'],
  'send-file-missing': ['/send-file-missing', { status: 404 }],
  download: ['/download'],
  cookie: ['/cookie', { headers: { Cookie: 'a=b.c' } }],
  'session-destroy': ['/session-destroy'],
  'session-regenerate-destroy': ['/session-regenerate-destroy'],
  'session-uninitialized': ['/session-uninitialized'],
  'session-reload': ['/session-reload'],
  'session-touch': ['/session-touch'],
  'rate-limit': ['/limited'],
  'rate-limit-group': ['/limited-group'],
  'rate-limit-manual': ['/limited-manually'],
  'rate-limit-exceeded': ['/exceeded', { status: 429 }],
  'rate-limit-banned': ['/banned', { status: 403 }],
  'compress-no-encoding': ['/text'],
  'compress-unsupported': ['/text', { headers: { 'Accept-Encoding': 'x-other' } }],
  'compress-stream-error': ['/stream-error', { headers: { 'Accept-Encoding': 'gzip' }, status: 500 }],
}
for (const encoding of ['gzip', 'deflate', 'br', 'zstd']) {
  const headers = { 'Accept-Encoding': encoding }
  for (const path of ['text', 'json', 'stream', 'web-stream', 'reply-compress']) {
    requests[`compress-${encoding}-${path}`] = [`/${path}`, { headers }]
  }
  requests[`compress-${encoding}-cut-off`] = ['/endless', { headers, ending: 'during-reply' }]
}
for (const [name, [path, request]] of Object.entries(requests)) {
  scenarios[name] = { run: () => exchange(app.server, path, request) }
}

const post = (body: Buffer, status: number) => async () => {
  await new Promise<void>((resolve, reject) => {
    const headers = { 'content-type': 'application/json', 'content-encoding': 'gzip' }
    const request = http.request({
      port: app.server.address().port,
      host: '127.0.0.1',
      path: '/decompress',
      method: 'POST',
      headers,
      agent: false,
    })
    request.once('error', reject)
    request.once('response', (response) => {
      response.resume()
      response.once('close', () => (response.statusCode === status ? resolve() : reject(new Error(`Got ${response.statusCode}`))))
    })
    request.end(body)
  })
}
scenarios['decompress-request'] = { run: post(gzipSync('{"a":1}'), 200) }
scenarios['decompress-request-truncated'] = { run: post(gzipSync('{"a":1}').subarray(0, 15), 400) }
scenarios['decompress-request-invalid'] = { run: post(Buffer.from('abc'), 400) }

let cookie: string
scenarios['session-reused'] = {
  async setup() {
    cookie = (await app.inject('/session')).headers['set-cookie'].split(';')[0]
  },
  run: () => app.inject({ url: '/session', headers: { cookie } }),
}
scenarios['instance-per-cycle'] = {
  async run() {
    const instance = await createApp()
    await instance.listen({ port: 0, host: '127.0.0.1' })
    await exchange(instance.server, '/json')
    await exchange(instance.server, '/limited')
    await instance.close()
  },
}
