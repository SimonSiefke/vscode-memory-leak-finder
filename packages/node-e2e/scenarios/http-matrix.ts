import http from 'node:http'
import https from 'node:https'
import { cert, key } from '../src/certificate.ts'
import { listen, longLivedSignal, nextEvent, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

const body = 'x'.repeat(100_000)

const handler: http.RequestListener = (request, response) => {
  request.on('error', noop)
  response.on('error', noop)
  const path = request.url
  if (path === '/hang') return
  if (path === '/partial') return void response.write('partial')
  if (path === '/server-destroy') return void response.destroy()
  if (path === '/server-destroy-body') return void response.write('partial', () => response.destroy())
  if (path === '/server-timeout') return void response.setTimeout(5, () => response.destroy())
  request.resume()
  request.on('end', (): void => {
    if (path === '/chunked') {
      response.write('a')
      response.addTrailers({ 'x-trailer': 'a' })
      return void response.end('b')
    }
    if (path === '/info') {
      response.writeEarlyHints({ link: '</style.css>; rel=preload' })
      response.writeProcessing()
    }
    if (path === '/no-content') {
      response.statusCode = 204
      return void response.end()
    }
    response.end(path === '/large' ? body : 'ok')
  })
}

const consume = async (request: http.ClientRequest) => {
  const response: http.IncomingMessage = await nextEvent(request, 'response')
  response.resume()
  await waitForClose(response)
}

const endings: Record<
  string,
  { path?: string; method?: string; options?: http.RequestOptions; run: (request: http.ClientRequest) => Promise<void> }
> = {
  complete: { run: consume },
  'large-body': { path: '/large', run: consume },
  chunked: { path: '/chunked', run: consume },
  informational: { path: '/info', run: consume },
  'no-content': { path: '/no-content', run: consume },
  post: {
    method: 'POST',
    run: async (request) => {
      request.write(body)
      request.end(body)
      await consume(request)
    },
  },
  head: { method: 'HEAD', run: consume },
  'unread-body-destroyed': {
    path: '/large',
    run: async (request) => {
      const response = await nextEvent(request, 'response')
      response.destroy()
      await waitForClose(request)
    },
  },
  'long-lived-signal': { options: { signal: longLivedSignal }, run: consume },
  'request-timeout-option': { options: { timeout: 300_000 }, run: consume },
  'set-timeout': {
    run: async (request) => {
      request.setTimeout(300_000)
      await consume(request)
    },
  },
  'timeout-fires': {
    path: '/hang',
    options: { timeout: 5 },
    run: async (request) => {
      request.on('timeout', () => request.destroy())
      await waitForClose(request)
    },
  },
  'destroy-before-connect': {
    run: async (request) => {
      request.destroy()
      await waitForClose(request)
    },
  },
  'destroy-before-response': {
    path: '/hang',
    options: { timeout: 300_000 },
    run: async (request) => {
      await nextEvent(request, 'finish')
      request.destroy()
      await waitForClose(request)
    },
  },
  'destroy-mid-body': {
    path: '/partial',
    options: { signal: longLivedSignal, timeout: 300_000 },
    run: async (request) => {
      const response = await nextEvent(request, 'response')
      response.on('error', noop)
      request.destroy(new Error('stop'))
      await waitForClose(request)
    },
  },
  'server-destroy': {
    path: '/server-destroy',
    options: { signal: longLivedSignal, timeout: 300_000 },
    run: (request) => waitForClose(request),
  },
  'server-destroy-body': {
    path: '/server-destroy-body',
    run: async (request) => {
      const response = await nextEvent(request, 'response')
      response.on('error', noop)
      response.resume()
      await waitForClose(response)
    },
  },
  'server-timeout': { path: '/server-timeout', run: (request) => waitForClose(request) },
}

export const scenarios: Record<string, Scenario> = {}

for (const [protocol, module] of Object.entries({ http, https } as Record<string, any>)) {
  const agents: Record<string, () => http.Agent | false | undefined> = {
    'no-agent': () => false,
    'new-agent': () => new module.Agent({ keepAlive: true, maxSockets: 1 }),
    'shared-agent': () => shared,
  }
  const shared: http.Agent = new module.Agent({ keepAlive: true, timeout: 300_000 })
  for (const [agentName, createAgent] of Object.entries(agents)) {
    for (const [ending, { method = 'GET', options, path = '/', run }] of Object.entries(endings)) {
      let server: http.Server
      let port = 0
      scenarios[`${protocol}-${agentName}-${ending}`] = {
        async setup() {
          server = protocol === 'https' ? https.createServer({ cert, key }, handler) : http.createServer(handler)
          server.on('clientError', (error, socket) => socket.destroy())
          port = await listen(server)
        },
        async run() {
          const agent = createAgent()
          const request: http.ClientRequest = module.request({ host: '127.0.0.1', port, path, method, agent, ca: cert, ...options })
          request.on('error', noop)
          if (method !== 'POST') request.end()
          await run(request)
          if (agentName === 'new-agent') (agent as http.Agent).destroy()
        },
        teardown() {
          shared.destroy()
          server.closeAllConnections()
          server.close()
        },
      }
    }
  }
}
