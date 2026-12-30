import { createReadStream, writeFileSync } from 'node:fs'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import { PassThrough, Readable } from 'node:stream'
import { cert, key } from '../../src/certificate.ts'
import { expectError, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { endless, exchange, type Request } from './shared-http/exchange.ts'

export const packages = { fastify: '5.12.10' }

let Fastify: any
let errorCodes: any
let app: any
let app2: any
let port: number
let port2: number

const endlessWeb = () =>
  new ReadableStream({
    async pull(controller) {
      await new Promise(setImmediate)
      controller.enqueue(Buffer.from('x'.repeat(1000)))
    },
  })

const hooks = ['onRequest', 'preParsing', 'preValidation', 'preHandler', 'preSerialization', 'onSend', 'onError', 'onResponse']

const inputSchema = { type: 'object', properties: { a: { type: 'integer' } } }

const addRoutes = (instance: any) => {
  instance.setErrorHandler((error: any, _: any, reply: any) => reply.code(error.statusCode ?? 500).send({ message: error.message }))
  instance.addContentTypeParser('application/x-custom', { parseAs: 'buffer' }, async (_: any, body: Buffer) => body.length)
  instance.addContentTypeParser('application/x-stream', (_: any, payload: any, done: any) => done(null, payload))
  instance.addContentTypeParser('application/x-fail', async () => {
    throw Object.assign(new Error('parser'), { statusCode: 400 })
  })
  instance.decorateRequest('user', null)
  instance.decorateReply('decorated', function (this: any) {
    return this.send({ user: this.request.user })
  })
  instance.get('/json', async () => ({ hello: 'world' }))
  instance.get('/callback', (_: any, reply: any) => reply.send({ hello: 'world' }))
  instance.get('/text', async () => 'text')
  instance.get('/buffer', async () => Buffer.alloc(100_000))
  instance.get('/empty', (_: any, reply: any) => reply.code(204).send())
  instance.get('/redirect', (_: any, reply: any) => reply.redirect('/json'))
  instance.get('/missing', (_: any, reply: any) => reply.callNotFound())
  instance.get('/throw', async () => {
    throw new Error('handler')
  })
  instance.get('/decorated', (request: any, reply: any) => {
    request.user = { id: 1 }
    reply.decorated()
  })
  instance.get('/stream', (_: any, reply: any) => reply.send(Readable.from(['a', 'b'])))
  instance.get('/file', (_: any, reply: any) => reply.send(createReadStream('fastify.txt')))
  instance.get('/file-missing', (_: any, reply: any) => reply.send(createReadStream('fastify-missing.txt')))
  instance.get('/stream-error', (_: any, reply: any) => {
    const stream = new PassThrough()
    reply.send(stream)
    stream.destroy(new Error('stream'))
  })
  instance.get('/web-stream', (_: any, reply: any) => reply.send(new Blob(['abc']).stream()))
  instance.get('/response', (_: any, reply: any) => reply.send(new Response('abc', { headers: { a: 'b' } })))
  instance.get('/endless', (_: any, reply: any) => reply.send(endless()))
  instance.get('/endless-web', (_: any, reply: any) => reply.send(endlessWeb()))
  instance.get('/endless-response', (_: any, reply: any) => reply.send(new Response(endlessWeb())))
  instance.get('/trailer', (_: any, reply: any) => {
    reply.trailer('etag', async () => 'a')
    reply.send('with trailer')
  })
  instance.get('/hijack', (_: any, reply: any) => {
    reply.hijack()
    reply.raw.end('raw')
  })
  instance.get('/hijack-endless', { handlerTimeout: 300_000 }, (_: any, reply: any) => {
    reply.hijack()
    const stream = endless()
    reply.raw.on('close', () => stream.destroy())
    stream.pipe(reply.raw)
  })
  instance.get('/wait', async (request: any) => {
    await new Promise((resolve) => request.raw.once('close', resolve))
    return {}
  })
  instance.get('/signal', async (request: any) => {
    if (!request.signal.aborted) await new Promise((resolve) => request.signal.addEventListener('abort', resolve, { once: true }))
    return {}
  })
  instance.get('/signal-any', async (request: any) => {
    const signal = AbortSignal.any([request.signal, longLivedSignal])
    return { aborted: signal.aborted }
  })
  instance.get('/signal-unused', async (request: any) => ({ aborted: request.signal.aborted }))
  instance.get('/handler-timeout', { handlerTimeout: 5 }, (request: any) => new Promise((resolve) => request.raw.once('close', resolve)))
  instance.get('/handler-timeout-signal', { handlerTimeout: 5 }, async (request: any) => {
    await new Promise((resolve) => request.signal.addEventListener('abort', resolve, { once: true }))
    throw request.signal.reason
  })
  instance.get('/handler-in-time', { handlerTimeout: 300_000 }, async () => ({}))
  instance.get('/handler-timeout-wait', { handlerTimeout: 300_000 }, async (request: any) => {
    await new Promise((resolve) => request.raw.once('close', resolve))
    return {}
  })
  instance.get('/handler-timeout-endless', { handlerTimeout: 300_000 }, (_: any, reply: any) => reply.send(endless()))
  instance.get('/on-timeout', { onTimeout: async () => {} }, async () => ({}))
  instance.get('/on-abort', { onRequestAbort: async () => {} }, async (request: any) => {
    await new Promise((resolve) => request.raw.once('close', resolve))
    return {}
  })
  instance.get('/on-abort-throws', { onRequestAbort: async () => Promise.reject(new Error('abort hook')) }, async (request: any) => {
    await new Promise((resolve) => request.raw.once('close', resolve))
    return {}
  })
  instance.post('/body', async (request: any) => ({ body: request.body }))
  instance.post('/body-stream', async (request: any) => {
    let size = 0
    for await (const chunk of request.body) size += chunk.length
    return { size }
  })
  instance.post('/body-unread', async () => ({}))
  instance.post('/body-limit', { bodyLimit: 10 }, async () => ({}))
  instance.post(
    '/schema',
    {
      schema: {
        body: { type: 'object', required: ['a'], properties: { a: { type: 'integer' } } },
        response: { 200: { type: 'object', properties: { a: { type: 'integer' } } } },
      },
    },
    async (request: any) => ({ a: request.body.a, dropped: true }),
  )
  instance.get(
    '/serialization-error',
    { schema: { response: { 200: { type: 'object', required: ['a'], properties: { a: {} } } } } },
    async () => ({}),
  )
  instance.post('/validate-later', async (request: any) => ({ valid: request.validateInput(request.body, inputSchema) }))
  for (const hook of hooks) {
    const usesPayload = hook === 'preParsing' || hook === 'preSerialization' || hook === 'onSend'
    const handler = async () => (hook === 'onError' ? Promise.reject(new Error('handler')) : { ok: true })
    instance.get(`/${hook}-callback`, { [hook]: (...args: any[]) => args.at(-1)(...(usesPayload ? [null, args[2]] : [])) }, handler)
    instance.get(`/${hook}-async`, { [hook]: async (...args: any[]) => (usesPayload ? args[2] : undefined) }, handler)
    instance.get(`/${hook}-throws`, { [hook]: async () => Promise.reject(new Error(hook)) }, handler)
    if (!usesPayload && hook !== 'onError' && hook !== 'onResponse')
      instance.get(`/${hook}-replies`, { [hook]: async (_: any, reply: any) => reply.send({ early: true }) }, handler)
  }
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Fastify, errorCodes } = await importPackage('fastify'))
  writeFileSync('fastify.txt', 'x'.repeat(100_000))
  app = Fastify()
  addRoutes(app)
  app.addHook('onRequest', async () => {})
  await app.listen({ port: 0, host: '127.0.0.1' })
  ;({ port } = app.server.address())
  app2 = Fastify({ http2: true })
  addRoutes(app2)
  await app2.listen({ port: 0, host: '127.0.0.1' })
  ;({ port: port2 } = app2.server.address())
}

export const scenarios: Record<string, Scenario> = {}

const requests: Record<string, [path: string, request?: Request]> = {
  json: ['/json'],
  callback: ['/callback'],
  text: ['/text'],
  buffer: ['/buffer'],
  empty: ['/empty', { status: 204 }],
  redirect: ['/redirect', { status: 302 }],
  'not-found': ['/unknown', { status: 404 }],
  'call-not-found': ['/missing', { status: 404 }],
  'handler-throws': ['/throw', { status: 500 }],
  'decorated-reply': ['/decorated'],
  head: ['/json', { method: 'HEAD' }],
  stream: ['/stream'],
  'file-stream': ['/file'],
  'file-stream-missing': ['/file-missing', { status: 500 }],
  'stream-error': ['/stream-error', { status: 500 }],
  'web-stream': ['/web-stream'],
  response: ['/response'],
  trailer: ['/trailer'],
  hijack: ['/hijack'],
  'signal-unused': ['/signal-unused'],
  'signal-any': ['/signal-any'],
  'handler-in-time': ['/handler-in-time'],
  'handler-timeout': ['/handler-timeout', { status: 503 }],
  'handler-timeout-signal': ['/handler-timeout-signal', { status: 503 }],
  'on-timeout-hook': ['/on-timeout'],
  'body-json': ['/body', { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } }],
  'body-json-invalid': ['/body', { method: 'POST', body: '{"a"', headers: { 'Content-Type': 'application/json' }, status: 400 }],
  'body-custom-parser': ['/body', { method: 'POST', body: 'abc', headers: { 'Content-Type': 'application/x-custom' } }],
  'body-parser-throws': ['/body', { method: 'POST', body: 'abc', headers: { 'Content-Type': 'application/x-fail' }, status: 400 }],
  'body-unsupported': ['/body', { method: 'POST', body: 'abc', headers: { 'Content-Type': 'application/x-other' }, status: 415 }],
  'body-stream': ['/body-stream', { method: 'POST', body: 'x'.repeat(100_000), headers: { 'Content-Type': 'application/x-stream' } }],
  'body-stream-unread': ['/body-unread', { method: 'POST', body: 'x'.repeat(1000), headers: { 'Content-Type': 'application/x-stream' } }],
  'body-limit': ['/body-limit', { method: 'POST', body: '"0123456789"', headers: { 'Content-Type': 'application/json' }, status: 413 }],
  'schema-valid': ['/schema', { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } }],
  'schema-invalid': ['/schema', { method: 'POST', body: '{"a":"b"}', headers: { 'Content-Type': 'application/json' }, status: 400 }],
  'serialization-error': ['/serialization-error', { status: 500 }],
  'expect-continue': [
    '/body',
    { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json', Expect: '100-continue' }, status: 100 },
  ],
  'cut-headers': ['/json', { ending: 'before-headers' }],
  'cut-body-json': [
    '/body',
    { method: 'POST', body: '{"a":1}', headers: { 'Content-Type': 'application/json' }, ending: 'during-request' },
  ],
  'cut-body-stream': [
    '/body-stream',
    { method: 'POST', body: 'x'.repeat(1000), headers: { 'Content-Type': 'application/x-stream' }, ending: 'during-request' },
  ],
  'cut-handler': ['/wait', { ending: 'during-handler' }],
  'cut-handler-signal': ['/signal', { ending: 'during-handler' }],
  'cut-handler-timeout': ['/handler-timeout-wait', { ending: 'during-handler' }],
  'cut-on-abort-hook': ['/on-abort', { ending: 'during-handler' }],
  'cut-on-abort-hook-throws': ['/on-abort-throws', { ending: 'during-handler' }],
  'cut-stream': ['/endless', { ending: 'during-reply' }],
  'cut-stream-reset': ['/endless', { ending: 'reset-reply' }],
  'cut-web-stream': ['/endless-web', { ending: 'during-reply' }],
  'cut-response': ['/endless-response', { ending: 'during-reply' }],
  'cut-hijack': ['/hijack-endless', { ending: 'during-reply' }],
  'cut-timeout-stream': ['/handler-timeout-endless', { ending: 'during-reply' }],
}
for (const hook of hooks) {
  requests[`hook-${hook}-callback`] = [`/${hook}-callback`, { status: hook === 'onError' ? 500 : 200 }]
  requests[`hook-${hook}-async`] = [`/${hook}-async`, { status: hook === 'onError' ? 500 : 200 }]
  requests[`hook-${hook}-throws`] = [`/${hook}-throws`, { status: hook === 'onResponse' ? 200 : 500 }]
  if (['onRequest', 'preValidation', 'preHandler'].includes(hook)) requests[`hook-${hook}-replies`] = [`/${hook}-replies`]
}
for (const [name, [path, request]] of Object.entries(requests)) {
  scenarios[name] = { run: () => exchange(app.server, path, request) }
}

// One connection for all cycles: requests must not add up on the socket.
const keepAlive = (paths: readonly string[]): Scenario => {
  let agent: http.Agent
  return {
    setup() {
      agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
    },
    async run() {
      for (const path of paths) {
        await new Promise((resolve, reject) => {
          const request = http.get({ port, host: '127.0.0.1', path, agent }, (response) => response.resume().once('end', resolve))
          request.once('error', reject)
        })
      }
    },
    teardown: () => agent.destroy(),
  }
}
scenarios['keep-alive-json'] = keepAlive(['/json', '/callback', '/text'])
scenarios['keep-alive-streams'] = keepAlive(['/stream', '/web-stream', '/response', '/file', '/trailer'])
scenarios['keep-alive-signal'] = keepAlive(['/signal-unused', '/signal-any'])
scenarios['keep-alive-handler-timeout'] = keepAlive(['/handler-in-time', '/handler-timeout'])
scenarios['keep-alive-on-timeout-hook'] = keepAlive(['/on-timeout', '/json'])
scenarios['keep-alive-errors'] = keepAlive(['/throw', '/unknown', '/onRequest-throws', '/onSend-throws', '/serialization-error'])
scenarios['keep-alive-hijack'] = keepAlive(['/hijack'])

let session: http2.ClientHttp2Session
const http2Request = (ending: (stream: http2.ClientHttp2Stream) => unknown, path: string, ownSession: boolean): Scenario => ({
  setup() {
    session ??= http2.connect(`http://127.0.0.1:${port2}`)
  },
  async run() {
    const current = ownSession ? http2.connect(`http://127.0.0.1:${port2}`) : session
    const accepted = nextEvent(app2.server, 'stream')
    const stream = current.request({ ':path': path })
    stream.on('error', noop)
    const closed = [waitForClose(stream), waitForClose(await accepted)]
    await ending(stream)
    await Promise.all(closed)
    if (ownSession) {
      current.close()
      await waitForClose(current as any)
    }
  },
  teardown() {
    session?.destroy()
  },
})
for (const ownSession of [false, true]) {
  const prefix = ownSession ? 'http2-session' : 'http2-shared'
  const read = (stream: http2.ClientHttp2Stream) => stream.resume()
  const cancelAfterData = async (stream: http2.ClientHttp2Stream) => {
    await nextEvent(stream, 'data')
    stream.close(http2.constants.NGHTTP2_CANCEL)
  }
  const cancelNow = (stream: http2.ClientHttp2Stream) => stream.close(http2.constants.NGHTTP2_CANCEL)
  scenarios[`${prefix}-json`] = http2Request(read, '/json', ownSession)
  scenarios[`${prefix}-buffer`] = http2Request(read, '/buffer', ownSession)
  scenarios[`${prefix}-stream`] = http2Request(read, '/file', ownSession)
  scenarios[`${prefix}-web-stream`] = http2Request(read, '/web-stream', ownSession)
  scenarios[`${prefix}-error`] = http2Request(read, '/throw', ownSession)
  scenarios[`${prefix}-handler-timeout`] = http2Request(read, '/handler-timeout', ownSession)
  scenarios[`${prefix}-cancel-handler`] = http2Request(cancelNow, '/wait', ownSession)
  scenarios[`${prefix}-cancel-signal`] = http2Request(cancelNow, '/signal', ownSession)
  scenarios[`${prefix}-cancel-stream`] = http2Request(cancelAfterData, '/endless', ownSession)
  scenarios[`${prefix}-cancel-web-stream`] = http2Request(cancelAfterData, '/endless-web', ownSession)
}

const inject = (run: () => Promise<unknown>): Scenario => ({ run })
Object.assign(scenarios, {
  'inject-json': inject(() => app.inject('/json')),
  'inject-body': inject(() => app.inject({ method: 'POST', url: '/body', payload: { a: 1 } })),
  'inject-stream-payload': inject(() =>
    app.inject({
      method: 'POST',
      url: '/body-stream',
      payload: Readable.from(['a', 'b']),
      headers: { 'content-type': 'application/x-stream' },
    }),
  ),
  'inject-stream-response': inject(async () => {
    const response = await app.inject({ url: '/file', payloadAsStream: true })
    for await (const _ of response.stream()) {
    }
  }),
  'inject-stream-response-cancelled': inject(async () => {
    const response = await app.inject({ url: '/endless', payloadAsStream: true })
    const stream = response.stream()
    stream.on('error', noop)
    stream.destroy()
    await waitForClose(stream)
  }),
  'inject-signal': inject(() => app.inject({ url: '/json', signal: longLivedSignal })),
  'inject-signal-abort': inject(() => {
    const controller = new AbortController()
    const response = app.inject({ url: '/wait', signal: controller.signal })
    setImmediate(() => controller.abort())
    return expectError(() => response)
  }),
  'validate-input': inject(() => app.inject({ method: 'POST', url: '/validate-later', payload: { a: 1 } })),
})

// A whole server per cycle.
const instance = (run: () => Promise<unknown>): Scenario => ({ run })
const get = (server: any, path = '/') => exchange(server, path)
Object.assign(scenarios, {
  'instance-ready-close': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => ({}))
    await fastify.ready()
    await fastify.close()
  }),
  'instance-inject-close': instance(async () => {
    const fastify = Fastify()
    addRoutes(fastify)
    await fastify.inject('/json')
    await fastify.close()
  }),
  'instance-listen-close': instance(async () => {
    const fastify = Fastify()
    addRoutes(fastify)
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    await get(fastify.server, '/json')
    await fastify.close()
  }),
  'instance-listen-localhost': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => ({}))
    // Listens on 127.0.0.1 and ::1, with a second server.
    await fastify.listen({ port: 0 })
    for (const { address, port } of fastify.addresses()) {
      await new Promise((resolve, reject) => {
        http.get({ host: address, port, agent: false }, (response) => response.resume().once('close', resolve)).once('error', reject)
      })
    }
    await fastify.close()
  }),
  'instance-listen-signal-close': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => ({}))
    await fastify.listen({ port: 0, host: '127.0.0.1', signal: longLivedSignal })
    await get(fastify.server)
    await fastify.close()
  }),
  'instance-listen-signal-abort': instance(async () => {
    const controller = new AbortController()
    const fastify = Fastify()
    const closed = new Promise<void>((resolve) => fastify.addHook('onClose', async () => resolve()))
    await fastify.listen({ port: 0, host: '127.0.0.1', signal: controller.signal })
    controller.abort()
    await closed
  }),
  'instance-listen-port-in-use': instance(async () => {
    const fastify = Fastify()
    await expectError(() => fastify.listen({ port, host: '127.0.0.1' }))
    await fastify.close()
  }),
  'instance-listen-callback': instance(async () => {
    const fastify = Fastify()
    await new Promise<void>((resolve, reject) =>
      fastify.listen({ port: 0, host: '127.0.0.1' }, (error: any) => (error ? reject(error) : resolve())),
    )
    await fastify.close()
  }),
  'instance-close-idle-connection': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => ({}))
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    const client = net.connect(fastify.server.address().port, '127.0.0.1')
    client.write('GET / HTTP/1.1\r\nHost: a\r\n\r\n')
    await nextEvent(client, 'data')
    await Promise.all([waitForClose(client), fastify.close()])
  }),
  'instance-force-close-connections': instance(async () => {
    const fastify = Fastify({ forceCloseConnections: true })
    fastify.get('/', (_: any, reply: any) => reply.send(endless()))
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    const client = net.connect(fastify.server.address().port, '127.0.0.1')
    client.on('error', noop)
    client.write('GET / HTTP/1.1\r\nHost: a\r\n\r\n')
    await nextEvent(client, 'data')
    await Promise.all([waitForClose(client), fastify.close()])
  }),
  'instance-https': instance(async () => {
    const fastify = Fastify({ https: { key, cert } })
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    await fastify.close()
  }),
  'instance-http2': instance(async () => {
    const fastify = Fastify({ http2: true, forceCloseConnections: true })
    fastify.get('/', async () => ({}))
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    const client = http2.connect(`http://127.0.0.1:${fastify.server.address().port}`)
    const stream = client.request({ ':path': '/' }).resume()
    await waitForClose(stream)
    await Promise.all([waitForClose(client as any), fastify.close()])
  }),
  'instance-server-factory': instance(async () => {
    const fastify = Fastify({ serverFactory: (handler: any) => http.createServer(handler) })
    fastify.get('/', async () => ({}))
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    await get(fastify.server)
    await fastify.close()
  }),
  'instance-plugins': instance(async () => {
    const fastify = Fastify()
    fastify.decorate('config', {})
    fastify.addSchema({ $id: 'shared', type: 'object', properties: { a: { type: 'string' } } })
    for (let index = 0; index < 5; index++) {
      fastify.register(
        async (child: any) => {
          child.decorate('own', {})
          child.decorateRequest('mine', null)
          child.addHook('onRequest', async () => {})
          child.addHook('onClose', async () => {})
          child.setErrorHandler(noop)
          child.setNotFoundHandler(noop)
          child.get('/', { schema: { querystring: { $ref: 'shared#' }, response: { 200: { $ref: 'shared#' } } } }, async () => ({ a: 'b' }))
        },
        { prefix: `/p${index}` },
      )
    }
    await fastify.inject('/p1?a=b')
    await fastify.close()
  }),
  'instance-plugin-fails': instance(async () => {
    const fastify = Fastify()
    fastify.register(async () => {
      throw new Error('plugin')
    })
    await expectError(() => fastify.ready())
    await fastify.close()
  }),
  'instance-plugin-timeout': instance(async () => {
    const fastify = Fastify({ pluginTimeout: 5 })
    fastify.register((_: any, __: any, ___: any) => {})
    await expectError(() => fastify.ready())
    await fastify.close()
  }),
  'instance-close-hook-throws': instance(async () => {
    const fastify = Fastify()
    fastify.addHook('onClose', async () => {
      throw new Error('close')
    })
    await fastify.ready()
    await fastify.close().catch(noop)
  }),
  'instance-logger': instance(async () => {
    const stream = new PassThrough()
    stream.resume()
    const fastify = Fastify({ logger: { level: 'info', stream } })
    fastify.get('/', async (request: any) => request.log.info('hello') ?? {})
    await fastify.inject('/')
    await fastify.close()
  }),
  'instance-never-ready': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => ({}))
    await fastify.close()
  }),
  'instance-close-during-request': instance(async () => {
    const fastify = Fastify()
    fastify.get('/', async () => {
      await new Promise(setImmediate)
      return {}
    })
    await fastify.listen({ port: 0, host: '127.0.0.1' })
    const requested = nextEvent(fastify.server, 'request')
    const response = get(fastify.server)
    await requested
    await Promise.all([response, fastify.close()])
  }),
  'error-code-create': instance(async () => new errorCodes.FST_ERR_NOT_FOUND()),
})
