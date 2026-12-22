import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import { Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import zlib from 'node:zlib'
import { cert, key } from '../../src/certificate.ts'
import { expectError, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { got: '16.3.2', keyv: '5.6.0', 'tough-cookie': '6.1.1' }
let got: any
let Keyv: any
let CookieJar: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  got = (await importPackage('got')).default
  Keyv = (await importPackage('keyv')).Keyv
  CookieJar = (await importPackage('tough-cookie')).CookieJar
}

export const scenarios: Record<string, Scenario> = {}

const body = 'response body '.repeat(20_000)
const compressed = zlib.gzipSync(body)
const agent = { http: new http.Agent({ keepAlive: true }), https: new https.Agent({ keepAlive: true }) }
let failures = 0

const reset = (request: any) => (request.stream ? request.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : request.socket.destroy())

// Works for HTTP/1 and the HTTP/2 compatibility API.
const handle = (request: any, response: any) => {
  request.on('error', noop)
  response.on('error', noop)
  switch (request.url.split('?')[0]) {
    case '/hang':
      break
    case '/echo':
      request.pipe(response)
      break
    case '/early':
      response.end('early')
      break
    case '/status':
      response.writeHead(500)
      response.end('failed')
      break
    case '/flaky':
      response.writeHead(failures++ % 2 ? 200 : 503)
      response.end(body)
      break
    case '/empty':
      response.writeHead(204)
      response.end()
      break
    case '/gzip':
      response.writeHead(200, { 'content-encoding': 'gzip' })
      response.end(compressed)
      break
    case '/bad-gzip':
      response.writeHead(200, { 'content-encoding': 'gzip' })
      response.end('not compressed')
      break
    case '/redirect':
      response.writeHead(302, { location: '/ok' })
      response.end()
      break
    case '/loop':
      response.writeHead(302, { location: '/loop' })
      response.end()
      break
    case '/reset':
      reset(request)
      break
    case '/half':
      response.write(body)
      setImmediate(reset, request)
      break
    case '/endless':
      response.write(body)
      break
    case '/cached':
      response.writeHead(200, { 'cache-control': 'max-age=1000' })
      response.end(body)
      break
    case '/revalidate':
      response.writeHead(request.headers['if-none-match'] ? 304 : 200, { 'cache-control': 'no-cache', etag: '"a"' })
      response.end(request.headers['if-none-match'] ? undefined : 'body')
      break
    case '/cookie':
      response.writeHead(200, { 'set-cookie': 'a=b' })
      response.end('cookie')
      break
    case '/page':
      response.writeHead(200, { link: '</page?next>; rel="next"' })
      response.end('[1,2,3]')
      break
    default:
      response.end(body)
  }
}

let url: string
let tlsUrl: string
const useServers = async () => {
  if (url) return
  url = `http://127.0.0.1:${await listen(http.createServer(handle))}`
  tlsUrl = `https://127.0.0.1:${await listen(http2.createSecureServer({ cert, key, allowHTTP1: true }, handle))}`
}

const variants: Record<string, () => object> = {
  agent: () => ({ prefixUrl: url, agent }),
  'no-agent': () => ({ prefixUrl: url }),
  http2: () => ({ prefixUrl: tlsUrl, http2: true, https: { certificateAuthority: cert } }),
  cookies: () => ({ prefixUrl: url, agent, cookieJar: sharedJar }),
}
let sharedJar: any
const noRetry = { limit: 0 }

const slowBody = () => {
  let count = 0
  return new Readable({
    read() {
      if (count++ < 3) this.push('chunk')
    },
  }).on('error', noop)
}

type Client = any
const endings: Record<string, (client: Client) => Promise<unknown>> = {
  success: (client) => client('ok'),
  text: (client) => client('ok').text(),
  buffer: (client) => client('ok').buffer(),
  'error-status': (client) => expectError(() => client('status')),
  'no-content': (client) => client('empty'),
  gzip: (client) => client('gzip'),
  'bad-gzip': (client) => expectError(() => client('bad-gzip')),
  'invalid-json': (client) => expectError(() => client('ok').json()),
  redirect: (client) => client('redirect'),
  'redirect-loop': (client) => expectError(() => client('loop', { maxRedirects: 3 })),
  'server-reset': (client) => expectError(() => client('reset')),
  'server-reset-during-body': (client) => expectError(() => client('half')),
  retry: (client) => client('flaky', { retry: { limit: 2, calculateDelay: () => 1 } }),
  'retry-exhausted': (client) =>
    expectError(() => client('status', { retry: { limit: 2, calculateDelay: ({ computedValue }: any) => computedValue && 1 } })),
  'retry-server-reset': (client) =>
    expectError(() => client('reset', { retry: { limit: 2, calculateDelay: ({ computedValue }: any) => computedValue && 1 } })),
  'abort-during-retry-delay': async (client) => {
    const controller = new AbortController()
    const promise = client('status', { signal: controller.signal, retry: { limit: 2, calculateDelay: () => 100_000 } })
    const failed = expectError(() => promise)
    setTimeout(() => controller.abort(), 30)
    await failed
  },
  'timeout-request': (client) => expectError(() => client('hang', { timeout: { request: 20 } })),
  'timeout-response': (client) => expectError(() => client('hang', { timeout: { response: 20 } })),
  'timeout-socket': (client) => expectError(() => client('hang', { timeout: { socket: 20 } })),
  'timeout-read': (client) => expectError(() => client('endless', { timeout: { read: 20 } })),
  'timeout-unused': (client) =>
    client('ok', {
      timeout: { lookup: 1e6, connect: 1e6, secureConnect: 1e6, socket: 1e6, send: 1e6, response: 1e6, read: 1e6, request: 1e6 },
    }),
  abort: async (client) => {
    const controller = new AbortController()
    const promise = client('hang', { signal: controller.signal })
    setImmediate(() => controller.abort())
    await expectError(() => promise)
  },
  'abort-during-body': async (client) => {
    const controller = new AbortController()
    const promise = client('endless', { signal: controller.signal })
    promise.on('downloadProgress', ({ transferred }: any) => transferred && setImmediate(() => controller.abort()))
    await expectError(() => promise)
  },
  'already-aborted': (client) => expectError(() => client('ok', { signal: AbortSignal.abort() })),
  'post-json': (client) => client.post('echo', { json: { body } }).json(),
  'post-form': (client) => client.post('echo', { form: { a: 1 } }),
  'post-form-data': (client) => {
    const data = new FormData()
    data.append('file', new Blob([body]), 'a.txt')
    return client.post('echo', { body: data })
  },
  'post-stream': (client) => client.post('echo', { body: Readable.from([Buffer.from('a'), Buffer.from('b')]) }),
  'post-generator': (client) =>
    client.post('echo', {
      body: (async function* () {
        yield Buffer.from('a')
        yield Buffer.from('b')
      })(),
    }),
  'post-stream-server-reset': (client) => expectError(() => client.post('reset', { body: slowBody() })),
  'post-stream-timeout': (client) => expectError(() => client.post('hang', { body: slowBody(), timeout: { request: 30 } })),
  'post-stream-early-response': (client) => client.post('early', { body: slowBody(), timeout: { request: 1000 } }).catch(noop),
  hooks: (client) =>
    client('status', {
      hooks: {
        beforeRequest: [noop],
        beforeError: [(error: Error) => error],
        afterResponse: [
          (response: any, retry: any) =>
            response.statusCode === 500 ? retry({ url: `${response.request.options.url.origin}/ok`, prefixUrl: '' }) : response,
        ],
      },
    }),
  'hook-throws': (client) =>
    expectError(() =>
      client('ok', {
        hooks: {
          beforeRequest: [
            () => {
              throw new Error('stop')
            },
          ],
        },
      }),
    ),
  'hook-returns-response': (client) => client('ok', { hooks: { afterResponse: [(response: any) => response] } }),
  'paginate-all': (client) =>
    client.paginate.all('page', { pagination: { countLimit: 5, transform: (response: any) => JSON.parse(response.body) } }),
  'paginate-break': async (client) => {
    for await (const _ of client.paginate('page', { pagination: { transform: (response: any) => JSON.parse(response.body) } })) break
  },
  stream: async (client) => {
    for await (const _ of client.stream('ok'));
  },
  'stream-pipeline': (client) =>
    pipeline(
      client.stream('ok'),
      new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      }),
    ),
  'stream-post': (client) =>
    pipeline(
      Readable.from([Buffer.from('a'), Buffer.from('b')]),
      client.stream.post('echo'),
      new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      }),
    ),
  'stream-post-body': async (client) => {
    for await (const _ of client.stream.post('echo', { body }));
  },
  'stream-destroy': async (client) => {
    const stream = client.stream('endless')
    stream.on('error', noop)
    await nextEvent(stream, 'response')
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-destroy-immediately': async (client) => {
    const stream = client.stream('ok')
    stream.on('error', noop)
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-destroy-while-waiting': async (client) => {
    const stream = client.stream('hang')
    stream.on('error', noop)
    await nextEvent(stream, 'request')
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-break': async (client) => {
    for await (const _ of client.stream('endless')) break
  },
  'stream-abort': async (client) => {
    const controller = new AbortController()
    const stream = client.stream('endless', { signal: controller.signal })
    stream.once('data', () => controller.abort())
    await nextEvent(stream, 'error')
  },
  'stream-error-status': async (client) => {
    const stream = client.stream('status')
    stream.resume()
    await nextEvent(stream, 'error')
  },
  'stream-server-reset': async (client) => {
    const stream = client.stream('half')
    stream.resume()
    await nextEvent(stream, 'error')
  },
  'stream-retry': async (client) => {
    const start = (stream: any): Promise<unknown> =>
      new Promise((resolve, reject) => {
        stream.once('retry', (_count: number, _error: Error, createRetryStream: () => any) => resolve(start(createRetryStream())))
        stream.once('error', reject)
        stream.once('end', resolve)
        stream.resume()
      })
    await start(client.stream('flaky', { retry: { limit: 2, calculateDelay: () => 1 } }))
  },
  'stream-post-destroy': async (client) => {
    const stream = client.stream.post('echo')
    stream.on('error', noop)
    stream.write('a')
    await nextEvent(stream, 'data')
    stream.destroy()
    await waitForClose(stream)
  },
  'stream-post-early-response': async (client) => {
    const stream = client.stream.post('early')
    stream.on('error', noop)
    stream.write('a')
    stream.resume()
    await nextEvent(stream, 'end')
    stream.end()
    await nextEvent(stream, 'finish')
  },
}

for (const [variant, options] of Object.entries(variants)) {
  let client: any
  for (const [ending, run] of Object.entries(endings)) {
    if (variant === 'no-agent' && !/stream|abort|timeout|reset|^success$/.test(ending)) continue
    if (variant === 'cookies' && !/^(success|redirect|retry|stream|stream-destroy|abort)$/.test(ending)) continue
    scenarios[`${variant}-${ending}`] = {
      async setup() {
        await useServers()
        sharedJar ??= new CookieJar()
        client ??= got.extend({ ...options(), retry: noRetry, signal: longLivedSignal })
      },
      run: () => run(client),
    }
  }
}

let mapCache: any
let keyvCache: any
let agentClient: any
const useCaches = async () => {
  await useServers()
  mapCache ??= new Map()
  keyvCache ??= new Keyv()
  agentClient ??= got.extend({ prefixUrl: url, agent, retry: noRetry, signal: longLivedSignal })
}

const cacheEndings: Record<string, (options: any) => Promise<unknown>> = {
  hit: (options) => agentClient('cached', options),
  revalidate: (options) => agentClient('revalidate', options),
  'not-cacheable': (options) => agentClient('ok', options),
  'error-status': (options) => expectError(() => agentClient('status', options)),
  refused: (options) => expectError(() => got('http://127.0.0.1:1', { ...options, retry: noRetry })),
  'server-reset': (options) => expectError(() => agentClient('reset', options)),
  timeout: (options) => expectError(() => agentClient('hang', { ...options, timeout: { request: 20 } })),
  abort: async (options) => {
    const controller = new AbortController()
    const promise = agentClient('hang', { ...options, signal: controller.signal })
    setTimeout(() => controller.abort(), 20)
    await expectError(() => promise)
  },
  'server-reset-during-body': (options) => expectError(() => agentClient('half', options)),
  'stream-destroy': async (options) => {
    const stream = agentClient.stream('endless', options)
    stream.on('error', noop)
    await nextEvent(stream, 'response')
    stream.destroy()
    await waitForClose(stream)
  },
}
for (const [name, run] of Object.entries(cacheEndings)) {
  scenarios[`cache-map-${name}`] = { setup: useCaches, run: () => run({ cache: mapCache }) }
  scenarios[`cache-keyv-${name}`] = { setup: useCaches, run: () => run({ cache: keyvCache }) }
}

const others: Record<string, () => Promise<unknown>> = {
  'cache-per-request': () => agentClient('cached', { cache: new Map() }),
  'cookie-jar-per-request': () => agentClient('cookie', { cookieJar: new CookieJar() }),
  'cookie-jar-shared': () => agentClient('cookie', { cookieJar: sharedJar }),
  'extend-per-request': () => got.extend({ prefixUrl: url, agent, signal: longLivedSignal, hooks: { beforeRequest: [noop] } })('ok'),
  'agent-per-request': async () => {
    const own = new http.Agent({ keepAlive: true })
    await got(url, { agent: { http: own } })
    own.destroy()
  },
  'dns-cache': () => got(url.replace('127.0.0.1', 'localhost'), { dnsCache: true, dnsLookupIpVersion: 4, retry: noRetry }),
  refused: () => expectError(() => got('http://127.0.0.1:1', { retry: noRetry, signal: longLivedSignal })),
  'invalid-options': () => expectError(() => got(url, { nothing: 1, signal: longLivedSignal })),
  'http2-untrusted': () => expectError(() => got(tlsUrl, { http2: true, retry: noRetry, signal: longLivedSignal })),
  'http2-timeout-connect': () =>
    expectError(() =>
      got(`${tlsUrl}/hang`, {
        http2: true,
        https: { certificateAuthority: cert },
        retry: noRetry,
        timeout: { request: 30 },
        signal: longLivedSignal,
      }),
    ),
  'https-http1': () => got(tlsUrl, { https: { certificateAuthority: cert }, agent: { https: agent.https }, signal: longLivedSignal }),
}
for (const [name, run] of Object.entries(others)) {
  scenarios[name] = {
    async setup() {
      await useCaches()
      sharedJar ??= new CookieJar()
    },
    run,
  }
}
