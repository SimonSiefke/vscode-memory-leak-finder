import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { gzipSync } from 'node:zlib'
import { callback, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { endless, exchange, multipart, type Request } from './shared-http/exchange.ts'

export const packages = {
  express: '5.3.0',
  'body-parser': '2.4.0',
  compression: '1.8.2',
  'express-session': '1.19.0',
  multer: '2.5.0',
  'serve-static': '2.2.1',
}

let express: any
let bodyParser: any
let compression: any
let session: any
let multer: any
let serveStatic: any
let server: http.Server

const waitForAbort = (request: any) => new Promise((resolve) => request.once('close', resolve))

const createApp = () => {
  const app = express()
  app.set('env', 'test')
  app.engine('txt', (_: string, options: any, done: any) => done(null, `hello ${options.name}`))
  app.set('views', process.cwd() + '/express')
  app.set('view engine', 'txt')
  app.param('id', (_: any, __: any, next: any) => next())
  app.get('/json', (_: any, response: any) => response.json({ a: 1 }))
  app.get('/text', (_: any, response: any) => response.send('text'))
  app.get('/buffer', (_: any, response: any) => response.send(Buffer.alloc(100_000)))
  app.get('/redirect', (_: any, response: any) => response.redirect('/json'))
  app.get('/status', (_: any, response: any) => response.sendStatus(204))
  app.get('/jsonp', (_: any, response: any) => response.jsonp({ a: 1 }))
  app.get('/format', (_: any, response: any) => response.format({ json: () => response.json({}), default: () => response.end() }))
  app.get('/cookie', (_: any, response: any) => response.cookie('a', 'b').clearCookie('c').end())
  app.get('/item/:id', (request: any, response: any) => response.send(request.params.id))
  app.get('/throw', () => {
    throw new Error('handler')
  })
  app.get('/reject', async () => {
    throw new Error('handler')
  })
  app.get('/next-error', (_: any, __: any, next: any) => next(new Error('handler')))
  app.get('/next-route', (_: any, __: any, next: any) => next('route'))
  app.get('/next-route', (_: any, response: any) => response.end())
  app.get('/render', (_: any, response: any) => response.render('view', { name: 'a' }))
  app.get('/render-missing', (_: any, response: any) => response.render('missing'))
  app.get('/send-file', (_: any, response: any) => response.sendFile('small.txt', { root: 'express' }))
  app.get('/send-file-large', (_: any, response: any) => response.sendFile('large.txt', { root: 'express' }, noop))
  app.get('/send-file-missing', (_: any, response: any) => response.sendFile('missing.txt', { root: 'express' }))
  app.get('/download', (_: any, response: any) => response.download('express/small.txt', 'other.txt'))
  app.get('/stream', (_: any, response: any) => Readable.from(['a', 'b']).pipe(response))
  app.get('/endless', async (_: any, response: any) => pipeline(endless(), response).catch(noop))
  app.get('/endless-transform', async (_: any, response: any) => {
    const transform = new Transform({ transform: (chunk, _, done) => done(null, chunk) })
    await pipeline(endless(), transform, response).catch(noop)
  })
  app.get('/wait', async (request: any) => void (await waitForAbort(request)))
  app.get('/next-after-abort', async (request: any, _: any, next: any) => {
    await waitForAbort(request)
    next(new Error('too late'))
  })
  app.get('/signal', async (_: any, response: any) => {
    const controller = new AbortController()
    response.once('close', () => controller.abort())
    const signal = AbortSignal.any([controller.signal, longLivedSignal])
    if (!signal.aborted) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
  })
  const nested = express.Router({ mergeParams: true })
  nested.use((_: any, __: any, next: any) => next())
  nested.get('/json', (_: any, response: any) => response.json({}))
  nested.use((_: any, __: any, next: any) => next('router'))
  app.use('/nested', nested, (_: any, response: any) => response.status(404).end())
  const mounted = express()
  mounted.get('/json', (_: any, response: any) => response.json({}))
  app.use('/mounted', mounted)

  const echo = (request: any, response: any) => response.json({ type: typeof request.body })
  app.post('/body-json', express.json({ limit: 1000 }), echo)
  app.post('/body-urlencoded', express.urlencoded({ extended: true }), echo)
  app.post('/body-text', bodyParser.text(), echo)
  app.post('/body-raw', bodyParser.raw({ limit: '10mb' }), echo)
  app.post('/body-verify', bodyParser.json({ verify: () => Promise.reject(new Error('verify')).catch(noop) }), echo)
  app.post(
    '/body-verify-throws',
    bodyParser.json({
      verify() {
        throw new Error('verify')
      },
    }),
    echo,
  )
  app.post('/body-unread', (_: any, response: any) => response.end())

  const memory = multer({ storage: multer.memoryStorage(), limits: { fileSize: 400_000, files: 2 } })
  const disk = multer({ dest: 'express/uploads' })
  const custom = multer({
    storage: {
      _handleFile: (_: any, file: any, done: any) => file.stream.resume().once('end', () => done(null, { size: 0 })),
      _removeFile: (_: any, __: any, done: any) => done(null),
    },
  })
  const removeUploads = (request: any, response: any) => {
    const files = request.files ?? [request.file]
    for (const file of files) disk.storage._removeFile(request, file, noop)
    response.json({})
  }
  app.post('/upload-memory', memory.any(), echo)
  app.post('/upload-disk', disk.any(), removeUploads)
  app.post('/upload-custom', custom.any(), echo)
  app.post('/upload-single', memory.single('a'), echo)
  app.post('/upload-fields', memory.fields([{ name: 'a' }, { name: 'b' }]), echo)
  app.post('/upload-none', memory.none(), echo)
  app.post('/upload-small-limit', multer({ dest: 'express/uploads', limits: { fileSize: 10 } }).any(), echo)
  app.post('/upload-filter', multer({ fileFilter: (_: any, __: any, done: any) => done(null, false) }).any(), echo)
  app.post('/upload-filter-error', multer({ fileFilter: (_: any, __: any, done: any) => done(new Error('filter')) }).any(), echo)

  const compressed = express.Router()
  compressed.use(compression({ threshold: 0 }))
  compressed.get('/text', (_: any, response: any) => response.type('text').send('x'.repeat(10_000)))
  compressed.get('/stream', (_: any, response: any) => Readable.from(['a', 'b']).pipe(response.type('text')))
  compressed.get('/endless', async (_: any, response: any) => pipeline(endless(), response.type('text')).catch(noop))
  compressed.get('/endless-pipe', (_: any, response: any) => {
    const stream = endless()
    response.once('close', () => stream.destroy())
    stream.pipe(response.type('text'))
  })
  compressed.get('/flush', (request: any, response: any) => {
    response.type('text/event-stream')
    response.write('data: a\n\n')
    response.flush()
    if (request.query.end) response.end()
  })
  compressed.get('/drain', (_: any, response: any) => {
    response.type('text').write('x'.repeat(1_000_000))
    response.once('drain', () => response.end())
  })
  compressed.get('/file', (_: any, response: any) => response.sendFile('large.txt', { root: 'express' }, noop))
  app.use('/compressed', compressed)

  const store = new session.MemoryStore()
  app.use('/session', session({ secret: 'a', resave: false, saveUninitialized: false, store }))
  app.get('/session/uninitialized', (_: any, response: any) => response.json({}))
  app.get('/session/keep', (request: any, response: any) => {
    request.session.user = 1
    response.json({})
  })
  app.get('/session/destroy', (request: any, response: any) => {
    request.session.user = 1
    request.session.save(() => request.session.destroy(() => response.json({})))
  })
  app.get('/session/regenerate', (request: any, response: any) => {
    request.session.user = 1
    request.session.save(() => request.session.regenerate(() => request.session.destroy(() => response.json({}))))
  })
  app.get('/session/reload', (request: any, response: any) => {
    request.session.user = 1
    request.session.save(() => request.session.reload(() => request.session.destroy(() => response.json({}))))
  })
  app.get('/session/destroy-after-abort', async (request: any) => {
    request.session.user = 1
    await waitForAbort(request)
    request.session.destroy(noop)
  })

  app.use('/static', serveStatic('express', { index: false }))
  app.use('/static-fallthrough', serveStatic('express', { fallthrough: false }))
  app.use((error: any, _: any, response: any, next: any) => {
    if (response.headersSent) return next(error)
    response.status(error.status ?? error.statusCode ?? (error.code?.startsWith('LIMIT') ? 413 : 500)).json({ message: error.message })
  })
  return app
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: express } = await importPackage('express'))
  ;({ default: bodyParser } = await importPackage('body-parser'))
  ;({ default: compression } = await importPackage('compression'))
  ;({ default: session } = await importPackage('express-session'))
  ;({ default: multer } = await importPackage('multer'))
  ;({ default: serveStatic } = await importPackage('serve-static'))
  mkdirSync('express/uploads', { recursive: true })
  writeFileSync('express/view.txt', '')
  writeFileSync('express/small.txt', 'x'.repeat(1000))
  writeFileSync('express/large.txt', 'x'.repeat(20_000_000))
  server = createApp().listen(0, '127.0.0.1')
  await nextEvent(server, 'listening')
}

const files = [
  { name: 'field', value: 'abc' },
  { name: 'a', filename: 'a.txt', type: 'text/plain', value: 'a'.repeat(100) },
  { name: 'b', filename: 'b.txt', type: 'text/plain', value: 'b'.repeat(100) },
]
const largeFile = [{ name: 'a', filename: 'a.txt', type: 'text/plain', value: 'a'.repeat(300_000) }]
const json = (body: string): Request => ({ method: 'POST', body, headers: { 'Content-Type': 'application/json' } })

const requests: Record<string, [path: string, request?: Request]> = {
  json: ['/json'],
  head: ['/json', { method: 'HEAD' }],
  options: ['/json', { method: 'OPTIONS' }],
  text: ['/text'],
  buffer: ['/buffer'],
  redirect: ['/redirect', { status: 302 }],
  status: ['/status', { status: 204 }],
  jsonp: ['/jsonp?callback=a'],
  format: ['/format', { headers: { Accept: 'application/json' } }],
  cookie: ['/cookie'],
  params: ['/item/1'],
  'not-found': ['/unknown', { status: 404 }],
  'handler-throws': ['/throw', { status: 500 }],
  'handler-rejects': ['/reject', { status: 500 }],
  'next-error': ['/next-error', { status: 500 }],
  'next-route': ['/next-route'],
  render: ['/render'],
  'render-missing': ['/render-missing', { status: 500 }],
  'send-file': ['/send-file'],
  'send-file-range': ['/send-file', { headers: { Range: 'bytes=0-9' }, status: 206 }],
  'send-file-missing': ['/send-file-missing', { status: 404 }],
  'send-file-cut-off': ['/send-file-large', { ending: 'during-reply' }],
  'send-file-cut-before-reply': ['/send-file-large', { ending: 'during-handler' }],
  download: ['/download'],
  stream: ['/stream'],
  'stream-cut-off': ['/endless', { ending: 'during-reply' }],
  'stream-reset': ['/endless', { ending: 'reset-reply' }],
  'stream-transform-cut-off': ['/endless-transform', { ending: 'during-reply' }],
  'nested-router': ['/nested/json'],
  'nested-router-exit': ['/nested/unknown', { status: 404 }],
  'mounted-app': ['/mounted/json'],
  'mounted-app-not-found': ['/mounted/unknown', { status: 404 }],
  'cut-headers': ['/json', { ending: 'before-headers' }],
  'cut-handler': ['/wait', { ending: 'during-handler' }],
  'cut-handler-error-later': ['/next-after-abort', { ending: 'during-handler' }],
  'cut-handler-signal': ['/signal', { ending: 'during-handler' }],
  'body-json': ['/body-json', json('{"a":1}')],
  'body-json-invalid': ['/body-json', { ...json('{"a"'), status: 400 }],
  'body-json-limit': ['/body-json', { ...json(`"${'x'.repeat(2000)}"`), status: 413 }],
  'body-json-cut-off': ['/body-json', { ...json(`{"a":"${'x'.repeat(500)}"}`), ending: 'during-request' }],
  'body-json-charset': ['/body-json', { ...json('{}'), headers: { 'Content-Type': 'application/json; charset=x-other' }, status: 415 }],
  'body-urlencoded': [
    '/body-urlencoded',
    { method: 'POST', body: 'a[b]=c&d=e', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
  ],
  'body-text': ['/body-text', { method: 'POST', body: 'abc', headers: { 'Content-Type': 'text/plain' } }],
  'body-raw': ['/body-raw', { method: 'POST', body: 'x'.repeat(100_000), headers: { 'Content-Type': 'application/octet-stream' } }],
  'body-raw-cut-off': [
    '/body-raw',
    { method: 'POST', body: 'x'.repeat(100_000), headers: { 'Content-Type': 'application/octet-stream' }, ending: 'during-request' },
  ],
  'body-verify': ['/body-verify', json('{}')],
  'body-verify-throws': ['/body-verify-throws', { ...json('{}'), status: 403 }],
  'body-unread': ['/body-unread', json('{}')],
  'body-unsupported-encoding': [
    '/body-json',
    { ...json('{}'), headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'x-other' }, status: 415 },
  ],
  'upload-memory': ['/upload-memory', multipart(files)],
  'upload-memory-cut-off': ['/upload-memory', { ...multipart(largeFile), ending: 'during-request' }],
  'upload-memory-truncated': ['/upload-memory', { ...multipart(files, false), status: 500 }],
  'upload-disk': ['/upload-disk', multipart(files)],
  'upload-disk-large': ['/upload-disk', multipart(largeFile)],
  'upload-disk-cut-off': ['/upload-disk', { ...multipart(largeFile), ending: 'during-request' }],
  'upload-disk-truncated': ['/upload-disk', { ...multipart(files, false), status: 500 }],
  'upload-custom-storage': ['/upload-custom', multipart(files)],
  'upload-custom-storage-cut-off': ['/upload-custom', { ...multipart(largeFile), ending: 'during-request' }],
  'upload-single': ['/upload-single', multipart(files.slice(0, 2))],
  'upload-single-unexpected': ['/upload-single', { ...multipart(files), status: 413 }],
  'upload-fields': ['/upload-fields', multipart(files)],
  'upload-none': ['/upload-none', multipart(files.slice(0, 1))],
  'upload-file-size-limit': ['/upload-small-limit', { ...multipart(files), status: 413 }],
  'upload-filter': ['/upload-filter', multipart(files)],
  'upload-filter-error': ['/upload-filter-error', { ...multipart(files), status: 500 }],
  'upload-missing-boundary': [
    '/upload-memory',
    { method: 'POST', body: 'x', headers: { 'Content-Type': 'multipart/form-data' }, status: 500 },
  ],
  'session-uninitialized': ['/session/uninitialized'],
  'session-destroy': ['/session/destroy'],
  'session-regenerate': ['/session/regenerate'],
  'session-reload': ['/session/reload'],
  'session-destroy-after-abort': ['/session/destroy-after-abort', { ending: 'during-handler' }],
  static: ['/static/small.txt'],
  'static-missing': ['/static/missing.txt', { status: 404 }],
  'static-missing-no-fallthrough': ['/static-fallthrough/missing.txt', { status: 404 }],
  'static-directory-redirect': ['/static-fallthrough/uploads', { status: 301 }],
  'static-not-modified': ['/static/small.txt', { headers: { 'If-Modified-Since': 'Fri, 01 Jan 2100 00:00:00 GMT' }, status: 304 }],
  'static-cut-off': ['/static/large.txt', { ending: 'during-reply' }],
}
for (const encoding of ['gzip', 'deflate', 'br']) {
  const headers = { 'Accept-Encoding': encoding }
  requests[`compression-${encoding}-text`] = ['/compressed/text', { headers }]
  requests[`compression-${encoding}-stream`] = ['/compressed/stream', { headers }]
  requests[`compression-${encoding}-drain`] = ['/compressed/drain', { headers }]
  requests[`compression-${encoding}-flush`] = ['/compressed/flush?end=1', { headers }]
  requests[`compression-${encoding}-file`] = ['/compressed/file', { headers }]
  requests[`compression-${encoding}-cut-off`] = ['/compressed/endless', { headers, ending: 'during-reply' }]
  requests[`compression-${encoding}-pipe-cut-off`] = ['/compressed/endless-pipe', { headers, ending: 'during-reply' }]
  requests[`compression-${encoding}-flush-cut-off`] = ['/compressed/flush', { headers, ending: 'during-reply' }]
  requests[`compression-${encoding}-cut-before-reply`] = ['/compressed/file', { headers, ending: 'during-handler' }]
}
requests['compression-identity'] = ['/compressed/text']
requests['compression-head'] = ['/compressed/text', { method: 'HEAD', headers: { 'Accept-Encoding': 'gzip' } }]

export const scenarios: Record<string, Scenario> = {}
for (const [name, [path, request]] of Object.entries(requests)) {
  scenarios[name] = { run: () => exchange(server, path, request) }
}

scenarios['upload-temporary-files-removed'] = {
  async run() {
    await exchange(server, '/upload-disk', { ...multipart([...files, ...largeFile]), ending: 'during-request' })
    for (let attempt = 0; readdirSync('express/uploads').length; attempt++) {
      if (attempt > 1000) throw new Error('Temporary files were not removed')
      await new Promise(setImmediate)
    }
  },
}

let agent: http.Agent
scenarios['keep-alive'] = {
  setup() {
    agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
  },
  async run() {
    for (const path of ['/json', '/send-file', '/compressed/text', '/throw', '/session/destroy', '/static/small.txt']) {
      const headers = { 'accept-encoding': 'gzip' }
      const options = { port: (server.address() as net.AddressInfo).port, host: '127.0.0.1', path, headers, agent }
      await new Promise((resolve, reject) => {
        http.get(options, (response) => response.resume().once('end', resolve)).once('error', reject)
      })
    }
  },
  teardown: () => agent.destroy(),
}

let cookie: string
scenarios['session-reused'] = {
  async setup() {
    const text = await exchange(server, '/session/keep')
    cookie = /set-cookie: ([^;]+)/i.exec(text)![1]
  },
  run: () => exchange(server, '/session/keep', { headers: { Cookie: cookie } }),
}

scenarios['decompress-request'] = {
  async run() {
    await new Promise<void>((resolve, reject) => {
      const headers = { 'content-type': 'application/json', 'content-encoding': 'gzip' }
      const { port } = server.address() as net.AddressInfo
      const request = http.request({ port, host: '127.0.0.1', path: '/body-json', method: 'POST', headers, agent: false })
      request.once('error', reject)
      request.once('response', (response) => response.resume().once('close', resolve))
      request.end(gzipSync('{"a":1}'))
    })
  },
}

scenarios['app-per-cycle'] = {
  async run() {
    const current = createApp().listen(0, '127.0.0.1')
    await nextEvent(current, 'listening')
    await exchange(current, '/json')
    await exchange(current, '/session/destroy')
    await callback((done) => current.close(done))
  },
}
scenarios['app-per-cycle-idle-connection'] = {
  async run() {
    const current = express()
      .get('/', (_: any, response: any) => response.end())
      .listen(0, '127.0.0.1')
    await nextEvent(current, 'listening')
    const client = net.connect(current.address().port, '127.0.0.1')
    client.write('GET / HTTP/1.1\r\nHost: a\r\n\r\n')
    await nextEvent(client, 'data')
    await Promise.all([waitForClose(client), callback((done) => current.close(done))])
  },
}
scenarios['listen-port-in-use'] = {
  async run() {
    const { port } = server.address() as net.AddressInfo
    await new Promise<void>((resolve) => express().listen(port, '127.0.0.1', () => resolve()))
  },
}

let longLivedApp: any
scenarios['route-tree-replaced'] = {
  setup() {
    longLivedApp = express()
  },
  async run() {
    const router = express.Router()
    router.get('/', (_: any, response: any) => response.end())
    longLivedApp.use('/', router)
    longLivedApp.router.stack.pop()
  },
}
