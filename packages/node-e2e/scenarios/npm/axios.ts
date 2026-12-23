import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import { Readable } from 'node:stream'
import zlib from 'node:zlib'
import { cert, key } from '../../src/certificate.ts'
import { expectError, listen, longLivedSignal, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { axios: '1.22.0', 'form-data': '4.0.7' }
let axios: any
let NodeFormData: any
let cancelSource: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  axios = (await importPackage('axios')).default
  NodeFormData = (await importPackage('form-data')).default
  cancelSource = axios.CancelToken.source()
}

export const scenarios: Record<string, Scenario> = {}

const body = 'response body '.repeat(20_000)
const compressed = zlib.gzipSync(body)
const agent = new http.Agent({ keepAlive: true })
const httpsAgent = new https.Agent({ keepAlive: true, ca: cert })

const reset = (request: any) => (request.stream ? request.stream.close(http2.constants.NGHTTP2_INTERNAL_ERROR) : request.socket.destroy())

// Works for HTTP/1 and the HTTP/2 compatibility API.
const handle = (request: any, response: any) => {
  request.on('error', noop)
  response.on('error', noop)
  const path = request.url.split('?')[0]
  switch (path) {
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
    default:
      response.end(body)
  }
}

let url: string
let http2Url: string
let tlsUrl: string
let tunnelUrl: string
let proxyPort: number
const useServers = async () => {
  if (url) return
  url = `http://127.0.0.1:${await listen(http.createServer(handle))}`
  http2Url = `http://127.0.0.1:${await listen(http2.createServer(handle))}`
  tlsUrl = `https://127.0.0.1:${await listen(https.createServer({ cert, key }, handle))}`
  tunnelUrl = tlsUrl.replace('127.0.0.1', 'localhost')
  const proxy = http.createServer((request, response) => {
    const target = http.request(request.url!, { method: request.method, headers: request.headers }, (result) => {
      response.writeHead(result.statusCode!, result.headers)
      result.pipe(response)
    })
    target.on('error', () => response.destroy())
    response.on('close', () => target.destroy())
    request.pipe(target)
  })
  proxy.on('connect', (request, socket) => {
    const [host, port] = request.url!.split(':')
    if (request.headers['proxy-authorization'] === `Basic ${btoa('denied:1')}`) {
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n')
      return
    }
    const target = net.connect(Number(port), host, () => socket.write('HTTP/1.1 200 OK\r\n\r\n'))
    target.pipe(socket).pipe(target)
    for (const [a, b] of [
      [target, socket],
      [socket, target],
    ]) {
      a.on('error', noop)
      a.on('close', () => b.destroy())
    }
  })
  proxyPort = await listen(proxy)
}

const adapters: Record<string, () => object> = {
  http: () => ({ baseURL: url, httpAgent: agent }),
  native: () => ({ baseURL: url, httpAgent: agent, maxRedirects: 0 }),
  'no-agent': () => ({ baseURL: url }),
  http2: () => ({ baseURL: http2Url, httpVersion: 2 }),
  fetch: () => ({ baseURL: url, adapter: 'fetch' }),
}

const consume = async (stream: any) => {
  let size = 0
  for await (const chunk of stream) size += chunk.length
  return size
}
// Node.js streams are destroyed, web streams of the fetch adapter are cancelled.
const discard = async (stream: any) => {
  if (stream.cancel) return stream.cancel()
  stream.on('error', noop)
  const closed = waitForClose(stream)
  stream.destroy()
  await closed
}

type Request = (path: string, config?: object) => Promise<any>
const slowBody = () => {
  let count = 0
  return new Readable({
    read() {
      if (count++ < 3) this.push('chunk')
    },
  })
}

const endings: Record<string, (request: Request, adapter: string) => Promise<unknown>> = {
  success: (request) => request('/ok'),
  'error-status': (request) => expectError(() => request('/status')),
  'no-content': (request) => request('/empty'),
  gzip: (request) => request('/gzip'),
  'bad-gzip': (request) => expectError(() => request('/bad-gzip')),
  redirect: (request, adapter) =>
    adapter === 'native' || adapter === 'http2' ? expectError(() => request('/redirect')) : request('/redirect'),
  'redirect-loop': (request) => expectError(() => request('/loop')),
  'server-reset': (request) => expectError(() => request('/reset')),
  'server-reset-during-body': (request) => expectError(() => request('/half')),
  timeout: (request) => expectError(() => request('/hang', { timeout: 20 })),
  'timeout-during-body': (request) =>
    expectError(() => request('/endless', { timeout: 20, signal: longLivedSignal, responseType: 'json' })),
  'timeout-unused': (request) => request('/ok', { timeout: 300_000 }),
  abort: async (request) => {
    const controller = new AbortController()
    const promise = request('/hang', { signal: controller.signal, cancelToken: cancelSource.token })
    setImmediate(() => controller.abort())
    await expectError(() => promise)
  },
  'cancel-token': async (request) => {
    const source = axios.CancelToken.source()
    const promise = request('/hang', { signal: longLivedSignal, cancelToken: source.token })
    setImmediate(() => source.cancel())
    await expectError(() => promise)
  },
  'already-aborted': (request) => expectError(() => request('/ok', { signal: AbortSignal.abort(), cancelToken: cancelSource.token })),
  'max-content-length': (request) => expectError(() => request('/ok', { maxContentLength: 1000 })),
  'max-body-length': (request) => expectError(() => request('/echo', { method: 'post', data: body, maxBodyLength: 1000 })),
  'post-json': (request) => request('/echo', { method: 'post', data: { body } }),
  'post-stream': (request) => request('/echo', { method: 'post', data: Readable.from(['a', 'b']), duplex: 'half' }),
  'post-stream-error': (request) =>
    expectError(() =>
      request('/echo', {
        method: 'post',
        data: new Readable({
          read() {
            this.destroy(new Error('stop'))
          },
        }),
      }),
    ),
  'post-stream-server-reset': async (request) => {
    const data = slowBody().on('error', noop)
    await expectError(() => request('/reset', { method: 'post', data }))
    data.destroy()
  },
  'post-stream-early-response': async (request) => {
    const data = slowBody().on('error', noop)
    const promise = request('/early', { method: 'post', data })
    await promise.catch(noop)
    data.destroy()
  },
  'post-stream-max-body-length': async (request) => {
    const data = Readable.from([body, body]).on('error', noop)
    await expectError(() => request('/echo', { method: 'post', data, maxBodyLength: 1000 }))
  },
  'post-form-data': (request) => {
    const data = new FormData()
    data.append('file', new Blob([body]), 'a.txt')
    data.append('name', 'value')
    return request('/echo', { method: 'post', data })
  },
  progress: (request) => request('/echo', { method: 'post', data: body, onUploadProgress: noop, onDownloadProgress: noop }),
  stream: async (request) => consume((await request('/ok', { responseType: 'stream' })).data),
  'stream-destroy': async (request) => discard((await request('/endless', { responseType: 'stream' })).data),
  'stream-destroy-gzip': async (request) => discard((await request('/gzip', { responseType: 'stream' })).data),
  'stream-destroy-progress': async (request) =>
    discard((await request('/endless', { responseType: 'stream', onDownloadProgress: noop })).data),
  'stream-destroy-max-content-length': async (request) =>
    discard((await request('/endless', { responseType: 'stream', maxContentLength: 100_000_000 })).data),
  'stream-break-max-content-length': async (request) => {
    const { data } = await request('/endless', { responseType: 'stream', maxContentLength: 100_000_000 })
    for await (const _ of data) break
  },
  'stream-max-content-length-exceeded': async (request) => {
    // The fetch adapter already rejects the request because of the content-length header.
    await expectError(async () => consume((await request('/ok', { responseType: 'stream', maxContentLength: 10 })).data))
  },
  'stream-abort': async (request) => {
    const controller = new AbortController()
    const { data } = await request('/endless', { responseType: 'stream', signal: controller.signal, cancelToken: cancelSource.token })
    setImmediate(() => controller.abort())
    await expectError(() => consume(data))
  },
  'stream-server-reset': async (request) => {
    const { data } = await request('/half', { responseType: 'stream' })
    await expectError(() => consume(data))
  },
  'stream-no-content': async (request) => {
    const { data } = await request('/empty', { responseType: 'stream', timeout: 300_000 })
    if (data) await consume(data)
  },
  'error-status-stream': async (request) => {
    const error = await request('/status', { responseType: 'stream' }).then(noop, (reason) => reason)
    await consume(error.response.data)
  },
}

for (const [adapter, config] of Object.entries(adapters)) {
  for (const [ending, run] of Object.entries(endings)) {
    if (adapter === 'no-agent' && !/stream|abort|timeout|reset/.test(ending)) continue
    if (adapter === 'http2' && ending === 'redirect-loop') continue
    scenarios[`${adapter}-${ending}`] = {
      setup: useServers,
      // Every request also gets a long-lived signal and cancel token, unless the ending needs its own.
      run: () =>
        run(
          (path, extra) => axios.request({ url: path, ...config(), signal: longLivedSignal, cancelToken: cancelSource.token, ...extra }),
          adapter,
        ),
    }
  }
}

let shared: any
const others: Record<string, () => Promise<unknown>> = {
  'connection-refused': () => expectError(() => axios.get('http://127.0.0.1:1', { signal: longLivedSignal })),
  'invalid-url': () => expectError(() => axios.get('nothing://a', { signal: longLivedSignal, cancelToken: cancelSource.token })),
  'data-url': () => axios.get('data:text/plain,hello', { adapter: 'http', signal: longLivedSignal, cancelToken: cancelSource.token }),
  https: () => axios.get(`${tlsUrl}/ok`, { httpsAgent, signal: longLivedSignal }),
  'https-untrusted': () => expectError(() => axios.get(`${tlsUrl}/ok`, { signal: longLivedSignal })),
  'instance-per-request': async () => {
    const instance = axios.create({ baseURL: url, httpAgent: agent, timeout: 300_000 })
    instance.interceptors.request.use((config: any) => config)
    instance.interceptors.response.use((response: any) => response, Promise.reject)
    await instance.get('/ok', { signal: longLivedSignal })
  },
  'agent-per-request': async () => {
    const own = new http.Agent({ keepAlive: true })
    await axios.get(`${url}/ok`, { httpAgent: own })
    own.destroy()
  },
  'interceptors-eject': async () => {
    shared ??= axios.create({ baseURL: url, httpAgent: agent })
    const request = shared.interceptors.request.use((config: any) => config)
    const response = shared.interceptors.response.use((result: any) => result)
    await shared.get('/ok')
    shared.interceptors.request.eject(request)
    shared.interceptors.response.eject(response)
  },
  // The first interceptor stays, so that ejected ones are not at the end of the list.
  'interceptors-eject-overlapping': async () => {
    shared ??= axios.create({ baseURL: url, httpAgent: agent })
    const previous = lastInterceptor
    lastInterceptor = shared.interceptors.request.use((config: any) => config)
    if (previous !== undefined) shared.interceptors.request.eject(previous)
    await shared.get('/ok')
  },
  'interceptor-throws': async () => {
    const instance = axios.create({ baseURL: url, httpAgent: agent })
    instance.interceptors.request.use(() => {
      throw new Error('stop')
    })
    await expectError(() => instance.get('/ok', { signal: longLivedSignal, cancelToken: cancelSource.token }))
  },
  'retry-interceptor': async () => {
    const instance = axios.create({ baseURL: url, httpAgent: agent })
    instance.interceptors.response.use(undefined, (error: any) => instance.request({ ...error.config, url: '/ok' }))
    await instance.get('/status', { signal: longLivedSignal, cancelToken: cancelSource.token })
  },
  'transform-throws': () =>
    expectError(() =>
      axios.get(`${url}/ok`, {
        httpAgent: agent,
        signal: longLivedSignal,
        transformResponse: () => {
          throw new Error('stop')
        },
      }),
    ),
  'form-data-package': () => {
    const data = new NodeFormData()
    data.append('a', 'b')
    data.append('file', Readable.from(['x']), { filename: 'a', knownLength: 1 })
    return axios.post(`${url}/echo`, data, { httpAgent: agent })
  },
  'post-form': () => axios.postForm(`${url}/echo`, { a: 1, b: [1, 2] }, { httpAgent: agent }),
  proxy: () => axios.get(`${url}/ok`, { proxy: { host: '127.0.0.1', port: proxyPort }, httpAgent: agent }),
  'proxy-tunnel': () =>
    axios.get(`${tunnelUrl}/ok`, { proxy: { host: '127.0.0.1', port: proxyPort }, httpsAgent, signal: longLivedSignal }),
  'proxy-tunnel-denied': () =>
    expectError(() =>
      axios.get(`${tunnelUrl}/ok`, {
        proxy: { host: '127.0.0.1', port: proxyPort, auth: { username: 'denied', password: '1' } },
        httpsAgent,
      }),
    ),
  'proxy-tunnel-abort': async () => {
    const controller = new AbortController()
    const promise = axios.get(`${tunnelUrl}/hang`, {
      proxy: { host: '127.0.0.1', port: proxyPort },
      httpsAgent,
      signal: controller.signal,
    })
    setTimeout(() => controller.abort(), 20)
    await expectError(() => promise)
  },
  // Proxy services with rotating sessions use new credentials for every request.
  'proxy-tunnel-rotating-credentials': () =>
    axios.get(`${tunnelUrl}/ok`, {
      proxy: { host: '127.0.0.1', port: proxyPort, auth: { username: `session-${sessions++}`, password: 'a' } },
      httpsAgent,
    }),
  // The documentation shows this for the fetch function that SvelteKit creates for every request.
  'fetch-custom-per-request': () =>
    axios.get(`${url}/ok`, {
      adapter: 'fetch',
      env: { fetch: (input: any, init: any) => fetch(input, init), Request: null, Response: null },
    }),
  'fetch-custom-shared': () => axios.get(`${url}/ok`, { adapter: 'fetch', env: { fetch: sharedFetch, Request: null, Response: null } }),
  'http2-session-per-options': () =>
    axios.get(`${http2Url}/ok`, { httpVersion: 2, http2Options: { sessionTimeout: 1, settings: { maxFrameSize: 16_384 + sessions++ } } }),
}
let lastInterceptor: number | undefined
let sessions = 0
const sharedFetch = (input: any, init: any) => fetch(input, init)

for (const [name, run] of Object.entries(others)) scenarios[name] = { setup: useServers, run }
