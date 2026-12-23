import http from 'node:http'
import { listen, longLivedSignal, noop } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

const server = http.createServer(async (request, response) => {
  request.on('error', noop)
  response.on('error', noop)
  const path = request.url
  if (path === '/hang') return
  if (path === '/partial') return void response.write('partial')
  if (path === '/destroy') return void response.destroy()
  if (path === '/destroy-body') return void response.write('partial', () => response.destroy())
  if (path === '/redirect') return void response.writeHead(302, { location: '/' }).end()
  if (path === '/form') response.setHeader('content-type', 'application/x-www-form-urlencoded')
  if (path === '/events') return void response.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: 1\n\n')
  request.resume()
  request.on('end', () => response.end(path === '/large' ? 'x'.repeat(500_000) : path === '/json' ? '{"a":1}' : 'a=b'))
})
let url = ''
let started: Promise<void> | undefined
const setup = () => (started ??= listen(server).then((port) => void (url = `http://127.0.0.1:${port}`)))

export const scenarios: Record<string, Scenario> = {}

const bodies: Record<string, () => RequestInit> = {
  none: () => ({}),
  string: () => ({ body: 'hello' }),
  bytes: () => ({ body: new Uint8Array(1000) }),
  blob: () => ({ body: new Blob(['hello']) }),
  'form-data': () => {
    const body = new FormData()
    body.set('a', 'b')
    body.set('file', new File(['content'], 'a.txt'))
    return { body }
  },
  'search-params': () => ({ body: new URLSearchParams({ a: 'b' }) }),
  stream: () => ({ body: new Blob(['hello']).stream(), duplex: 'half' }) as RequestInit,
  'async-iterable': () =>
    ({
      body: (async function* () {
        yield Buffer.from('a')
      })() as any,
      duplex: 'half',
    }) as RequestInit,
}
const consumers: Record<string, [path: string, consume: (response: Response) => Promise<unknown>]> = {
  text: ['/', (response) => response.text()],
  json: ['/json', (response) => response.json()],
  'array-buffer': ['/large', (response) => response.arrayBuffer()],
  blob: ['/', (response) => response.blob()],
  'form-data': ['/form', (response) => response.formData()],
  cancel: ['/large', (response) => response.body!.cancel()],
  clone: ['/', (response) => Promise.all([response.clone().text(), response.text()])],
  'iterate-break': [
    '/large',
    async (response) => {
      for await (const _ of response.body!) break
    },
  ],
}
for (const [bodyName, createBody] of Object.entries(bodies)) {
  for (const [consumer, [path, consume]] of Object.entries(consumers)) {
    for (const signal of [undefined, longLivedSignal]) {
      const init = { method: bodyName === 'none' ? 'GET' : 'POST', ...(signal && { signal }) }
      scenarios[`${bodyName}-${consumer}${signal ? '-signal' : ''}`] = {
        setup,
        run: async () => consume(await fetch(url + path, { ...init, ...createBody() })),
      }
    }
  }
}

const failing = (path: string, consume = false, init = (): RequestInit => ({ signal: longLivedSignal })): Scenario => ({
  setup,
  async run() {
    try {
      const response = await fetch(url + path, init())
      if (consume) await response.text()
    } catch {
      return
    }
    throw new Error('Expected fetch to fail')
  },
})
scenarios['server-destroy'] = failing('/destroy')
scenarios['server-destroy-body'] = failing('/destroy-body', true)
scenarios['timeout-signal'] = failing('/hang', false, () => ({ signal: AbortSignal.timeout(5) }))
scenarios['timeout-signal-body'] = failing('/partial', true, () => ({ signal: AbortSignal.timeout(20) }))
scenarios['any-signal'] = failing('/hang', false, () => ({ signal: AbortSignal.any([longLivedSignal, AbortSignal.timeout(5)]) }))
scenarios['aborted-signal'] = failing('/', false, () => ({ signal: AbortSignal.abort() }))
scenarios['redirect-error'] = failing('/redirect', false, () => ({ redirect: 'error' }))
scenarios['redirect-follow'] = { setup, run: async () => (await fetch(`${url}/redirect`, { signal: longLivedSignal })).text() }
scenarios['redirect-manual'] = { setup, run: async () => (await fetch(`${url}/redirect`, { redirect: 'manual' })).text() }
scenarios['request-object'] = { setup, run: async () => (await fetch(new Request(url, { signal: longLivedSignal }).clone())).text() }
scenarios['data-url'] = { run: async () => (await fetch('data:text/plain,hello')).text() }
scenarios['unconsumed-response'] = { setup, run: () => fetch(`${url}/`) }
scenarios['request-signal-unused'] = { run: () => new Request('http://localhost', { signal: longLivedSignal }) }
scenarios['request-clone-unused'] = { run: () => new Request('http://localhost', { signal: longLivedSignal }).clone() }
scenarios['response-constructors'] = {
  run: () => [Response.json({ a: 1 }), Response.error(), Response.redirect('http://localhost'), new Response('a').clone()],
}
scenarios['headers'] = {
  run: () => {
    const headers = new Headers({ a: 'b' })
    headers.append('set-cookie', 'a=b')
    headers.getSetCookie()
    return [...headers]
  },
}
