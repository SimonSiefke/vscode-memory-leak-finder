import http from 'node:http'
import { createRequire } from 'node:module'
import net from 'node:net'
import { join } from 'node:path'
import { callback, expectError, listen, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { endless, exchange, type Request } from './shared-http/exchange.ts'

export const packages = {
  '@fastify/otel': '1.0.3',
  '@grpc/grpc-js': '1.14.7',
  '@opentelemetry/api': '1.10.0',
  '@opentelemetry/context-async-hooks': '3.2.0',
  '@opentelemetry/core': '3.2.0',
  '@opentelemetry/instrumentation': '0.303.0',
  '@opentelemetry/instrumentation-express': '0.75.0',
  '@opentelemetry/instrumentation-grpc': '0.303.0',
  '@opentelemetry/instrumentation-http': '0.303.0',
  '@opentelemetry/instrumentation-runtime-node': '0.40.0',
  '@opentelemetry/instrumentation-undici': '0.37.0',
  '@opentelemetry/sdk-metrics': '3.2.0',
  '@opentelemetry/sdk-trace': '3.2.0',
  express: '5.3.0',
  fastify: '5.12.10',
}

let api: any
let express: any
let grpc: any
let instrumentation: any
let HttpInstrumentation: any
let RuntimeNodeInstrumentation: any
let UndiciInstrumentation: any
let provider: any
let meterProvider: any
let reader: any
let fastify: any
let plain: http.Server
let expressServer: http.Server
let grpcServer: any
let grpcClient: any
let ended = 0

const respond = (request: http.IncomingMessage, response: http.ServerResponse) => {
  request.on('error', noop)
  if (request.url === '/endless') return void endless().on('error', noop).pipe(response)
  if (request.url === '/reset') return void request.socket.destroy()
  if (request.url === '/wait') return
  if (request.url === '/cut') return void response.writeHead(200, { 'content-length': 10 }).write('a', () => request.socket.destroy())
  if (request.url === '/error') response.statusCode = 500
  request.resume().on('end', () => response.end('ok'))
}

const grpcMethod = (name: string, responseStream: boolean) => ({
  path: `/test.Test/${name}`,
  requestStream: responseStream,
  responseStream,
  requestSerialize: Buffer.from,
  requestDeserialize: String,
  responseSerialize: Buffer.from,
  responseDeserialize: String,
})
const grpcService = { Unary: grpcMethod('Unary', false), Bidi: grpcMethod('Bidi', true) }

const startExpress = async () => {
  const app = express()
  app.use((_: any, __: any, next: any) => next())
  app.use(
    '/nested',
    express.Router().get('/json', (_: any, response: any) => response.json({})),
  )
  app.get('/json', (_: any, response: any) => response.json({}))
  app.get('/throw', () => {
    throw new Error('handler')
  })
  app.get('/wait', noop)
  app.get('/endless', (_: any, response: any) => {
    const stream = endless()
    response.once('close', () => stream.destroy())
    stream.pipe(response)
  })
  app.use((_: any, __: any, response: any, ___: any) => response.status(500).end())
  const server = http.createServer(app)
  await listen(server)
  return server
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  // Instrumentations patch what is loaded with require() after they are enabled.
  const require = createRequire(join(process.argv[3], 'package.json'))
  api = require('@opentelemetry/api')
  const { AsyncLocalStorageContextManager } = require('@opentelemetry/context-async-hooks')
  const { W3CTraceContextPropagator } = require('@opentelemetry/core')
  const { SimpleSpanProcessor, TracerProvider } = require('@opentelemetry/sdk-trace')
  const { MeterProvider, PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics')
  instrumentation = require('@opentelemetry/instrumentation')
  const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express')
  const { GrpcInstrumentation } = require('@opentelemetry/instrumentation-grpc')
  const { FastifyOtelInstrumentation } = require('@fastify/otel')
  ;({ HttpInstrumentation } = require('@opentelemetry/instrumentation-http'))
  ;({ RuntimeNodeInstrumentation } = require('@opentelemetry/instrumentation-runtime-node'))
  ;({ UndiciInstrumentation } = require('@opentelemetry/instrumentation-undici'))

  api.context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable())
  api.propagation.setGlobalPropagator(new W3CTraceContextPropagator())
  const exporter = {
    export: (spans: any, done: any) => {
      ended += spans.length
      done({ code: 0 })
    },
    shutdown: async () => {},
    forceFlush: async () => {},
  }
  provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] })
  api.trace.setGlobalTracerProvider(provider)
  reader = new PeriodicExportingMetricReader({
    exporter: { ...exporter, export: (_: any, done: any) => done({ code: 0 }) },
    exportIntervalMillis: 300_000,
  })
  meterProvider = new MeterProvider({ readers: [reader] })
  api.metrics.setGlobalMeterProvider(meterProvider)
  const fastifyInstrumentation = new FastifyOtelInstrumentation()
  instrumentation.registerInstrumentations({
    instrumentations: [
      new HttpInstrumentation(),
      new UndiciInstrumentation(),
      new ExpressInstrumentation(),
      new GrpcInstrumentation(),
      fastifyInstrumentation,
    ],
  })
  require('http')
  express = require('express')
  grpc = require('@grpc/grpc-js')

  plain = http.createServer(respond)
  await listen(plain)
  expressServer = await startExpress()
  fastify = require('fastify')()
  await fastify.register(fastifyInstrumentation.plugin())
  fastify.addHook('onRequest', async () => {})
  fastify.get('/json', async () => ({}))
  fastify.get('/throw', async () => Promise.reject(new Error('handler')))
  fastify.get('/wait', () => new Promise(noop))
  fastify.get('/endless', (_: any, reply: any) => reply.send(endless()))
  await fastify.listen({ port: 0, host: '127.0.0.1' })

  grpcServer = new grpc.Server()
  grpcServer.addService(grpcService, {
    Unary(call: any, done: any) {
      if (call.request === 'error') return done({ code: grpc.status.ABORTED, details: 'error' })
      if (call.request === 'wait') return call.once('cancelled', () => done({ code: grpc.status.CANCELLED }))
      done(null, call.request)
    },
    Bidi(call: any) {
      call.on('error', noop)
      call.on('data', (data: string) => (data === 'error' ? call.emit('error', new Error('stream')) : call.write(data)))
      call.on('end', () => call.end())
    },
  })
  const port = await callback((done) => grpcServer.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), done))
  const Client = grpc.makeGenericClientConstructor(grpcService, 'Test')
  grpcClient = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure())
}

const traced = (run: () => unknown): Scenario => ({
  async run() {
    const before = ended
    await run()
    await new Promise(setImmediate)
    await provider.forceFlush()
    // Without spans the scenario would not test the instrumentation.
    if (ended === before) throw new Error('Expected at least one span')
  },
})

export const scenarios: Record<string, Scenario> = {}

const requests: Record<string, [path: string, request?: Request]> = {
  json: ['/json'],
  'cut-reply': ['/endless', { ending: 'during-reply' }],
  'cut-handler': ['/wait', { ending: 'during-handler' }],
}
for (const [name, getServer] of Object.entries({ http: () => plain, express: () => expressServer, fastify: () => fastify.server })) {
  for (const [request, [path, options]] of Object.entries(requests)) {
    scenarios[`${name}-server-${request}`] = traced(() => exchange(getServer(), path, options))
  }
}
scenarios['express-server-nested'] = traced(() => exchange(expressServer, '/nested/json'))
scenarios['express-server-throws'] = traced(() => exchange(expressServer, '/throw', { status: 500 }))
scenarios['express-server-not-found'] = traced(() => exchange(expressServer, '/unknown', { status: 404 }))
scenarios['fastify-server-throws'] = traced(() => exchange(fastify.server, '/throw', { status: 500 }))
scenarios['fastify-server-not-found'] = traced(() => exchange(fastify.server, '/unknown', { status: 404 }))

const request = (path: string, options: object = {}) => {
  const { port } = plain.address() as net.AddressInfo
  return http.get({ port, host: '127.0.0.1', path, agent: false, ...options }).on('error', noop)
}
Object.assign(scenarios, {
  'http-client-get': traced(async () => {
    const client = request('/')
    const response = await nextEvent(client, 'response')
    response.resume()
    await waitForClose(client)
  }),
  'http-client-status-500': traced(async () => {
    const client = request('/error')
    const response = await nextEvent(client, 'response')
    response.resume()
    await waitForClose(client)
  }),
  'http-client-no-response-listener': traced(() => waitForClose(request('/'))),
  'http-client-reset': traced(() => waitForClose(request('/reset'))),
  'http-client-reply-cut': traced(async () => {
    const client = request('/cut')
    const response = await nextEvent(client, 'response')
    response.on('error', noop).resume()
    await waitForClose(response)
  }),
  'http-client-destroy-in-reply': traced(async () => {
    const client = request('/endless')
    const response = await nextEvent(client, 'response')
    response.on('error', noop)
    response.destroy()
    await waitForClose(client)
  }),
  'http-client-destroy-early': traced(async () => {
    const client = request('/wait')
    client.destroy()
    await waitForClose(client)
  }),
  'http-client-timeout': traced(async () => {
    const client = request('/wait', { timeout: 5 })
    client.once('timeout', () => client.destroy())
    await waitForClose(client)
  }),
  'http-client-long-lived-signal': traced(async () => {
    const client = request('/', { signal: longLivedSignal })
    const response = await nextEvent(client, 'response')
    response.resume()
    await waitForClose(client)
  }),
})

const address = (path: string) => `http://127.0.0.1:${(plain.address() as net.AddressInfo).port}${path}`
Object.assign(scenarios, {
  'undici-fetch': traced(async () => (await fetch(address('/'))).text()),
  'undici-fetch-status-500': traced(async () => (await fetch(address('/error'))).text()),
  'undici-fetch-long-lived-signal': traced(async () => (await fetch(address('/'), { signal: longLivedSignal })).text()),
  'undici-fetch-reset': traced(() => expectError(() => fetch(address('/reset')))),
  'undici-fetch-refused': traced(() => expectError(() => fetch('http://127.0.0.1:2'))),
  'undici-fetch-aborted': traced(() => {
    const controller = new AbortController()
    const response = fetch(address('/wait'), { signal: controller.signal })
    setImmediate(() => controller.abort())
    return expectError(() => response)
  }),
  'undici-fetch-cancel-body': traced(async () => {
    const response = await fetch(address('/endless'))
    await response.body!.cancel()
    await new Promise((resolve) => setTimeout(resolve, 5))
  }),
})

const unary = (value: string, options: object = {}) => callback((done) => grpcClient.Unary(value, options, done))
const bidi = async (use: (call: any) => unknown) => {
  const call = grpcClient.Bidi()
  call.on('error', noop)
  const status = nextEvent(call, 'status')
  await use(call.resume())
  await status
}
Object.assign(scenarios, {
  'grpc-unary': traced(() => unary('a')),
  'grpc-unary-error': traced(() => expectError(() => unary('error'))),
  'grpc-unary-deadline': traced(() => expectError(() => unary('wait', { deadline: Date.now() + 20 }))),
  'grpc-bidi': traced(() =>
    bidi((call) => {
      call.write('a')
      call.end()
    }),
  ),
  'grpc-bidi-server-error': traced(() => bidi((call) => call.write('error'))),
  'grpc-bidi-cancel': traced(() =>
    bidi(async (call) => {
      call.write('a')
      await nextEvent(call, 'data')
      call.cancel()
    }),
  ),
})

let agent: http.Agent
scenarios['express-keep-alive'] = {
  setup() {
    agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
  },
  ...traced(async () => {
    const { port } = expressServer.address() as net.AddressInfo
    for (const path of ['/json', '/nested/json', '/throw', '/unknown']) {
      const response = await nextEvent(http.get({ port, host: '127.0.0.1', path, agent }), 'response')
      await nextEvent(response.resume(), 'end')
    }
    await reader.collect()
  }),
  teardown: () => agent.destroy(),
}
scenarios['express-app-per-cycle'] = traced(async () => {
  const server = await startExpress()
  await exchange(server, '/json')
  server.close()
  await waitForClose(server)
})

let toggled: any
scenarios['instrumentation-toggled'] = {
  setup() {
    toggled = [new UndiciInstrumentation(), new RuntimeNodeInstrumentation()]
  },
  run() {
    for (const item of toggled) item.disable()
    for (const item of toggled) item.enable()
  },
  teardown() {
    for (const item of toggled) item.disable()
  },
}
scenarios['http-instrumentation-toggled'] = {
  setup() {
    toggled = [new HttpInstrumentation()]
  },
  run() {
    toggled[0].disable()
    toggled[0].enable()
  },
  teardown: () => toggled[0].disable(),
}
scenarios['undici-instrumentation-per-cycle'] = {
  run() {
    const unload = instrumentation.registerInstrumentations({ instrumentations: [new UndiciInstrumentation()] })
    unload()
  },
}
scenarios['http-instrumentation-per-cycle'] = {
  run() {
    const unload = instrumentation.registerInstrumentations({ instrumentations: [new HttpInstrumentation()] })
    unload()
  },
}
scenarios['runtime-node-instrumentation-per-cycle'] = {
  run() {
    const unload = instrumentation.registerInstrumentations({ instrumentations: [new RuntimeNodeInstrumentation()] })
    unload()
  },
}
