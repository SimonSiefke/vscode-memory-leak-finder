import { EventEmitter } from 'node:events'
import http from 'node:http'
import net from 'node:net'
import { listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = {
  '@opentelemetry/api': '1.10.0',
  '@opentelemetry/context-async-hooks': '3.2.0',
  '@opentelemetry/exporter-metrics-otlp-http': '0.303.0',
  '@opentelemetry/exporter-prometheus': '0.303.0',
  '@opentelemetry/exporter-trace-otlp-grpc': '0.303.0',
  '@opentelemetry/exporter-trace-otlp-http': '0.303.0',
  '@opentelemetry/exporter-trace-otlp-proto': '0.303.0',
  '@opentelemetry/resources': '3.2.0',
  '@opentelemetry/sdk-logs': '3.2.0',
  '@opentelemetry/sdk-metrics': '3.2.0',
  '@opentelemetry/sdk-node': '0.303.0',
  '@opentelemetry/sdk-trace': '3.2.0',
}

let api: any
let logs: any
let metrics: any
let trace: any
let resources: any
let NodeSDK: any
let PrometheusExporter: any
let OtlpHttp: any
let OtlpProto: any
let OtlpGrpc: any
let OtlpMetrics: any
let contextManager: any
let collector: http.Server
let collectorPort: number

export const load = async (importPackage: (name: string) => Promise<any>) => {
  api = await importPackage('@opentelemetry/api')
  trace = await importPackage('@opentelemetry/sdk-trace')
  metrics = await importPackage('@opentelemetry/sdk-metrics')
  logs = await importPackage('@opentelemetry/sdk-logs')
  resources = await importPackage('@opentelemetry/resources')
  ;({ NodeSDK } = await importPackage('@opentelemetry/sdk-node'))
  ;({ PrometheusExporter } = await importPackage('@opentelemetry/exporter-prometheus'))
  ;({ OTLPTraceExporter: OtlpHttp } = await importPackage('@opentelemetry/exporter-trace-otlp-http'))
  ;({ OTLPTraceExporter: OtlpProto } = await importPackage('@opentelemetry/exporter-trace-otlp-proto'))
  ;({ OTLPTraceExporter: OtlpGrpc } = await importPackage('@opentelemetry/exporter-trace-otlp-grpc'))
  ;({ OTLPMetricExporter: OtlpMetrics } = await importPackage('@opentelemetry/exporter-metrics-otlp-http'))
  const { AsyncLocalStorageContextManager } = await importPackage('@opentelemetry/context-async-hooks')
  contextManager = new AsyncLocalStorageContextManager().enable()
  api.context.setGlobalContextManager(contextManager)
  collector = http.createServer((request, response) => {
    request.on('error', noop)
    if (request.url === '/reset') return void request.socket.destroy()
    if (request.url === '/wait') return void request.resume()
    if (request.url === '/cut') return void response.writeHead(200, { 'content-length': 10 }).write('{', () => request.socket.destroy())
    request.resume().on('end', () => {
      if (request.url === '/unavailable') response.writeHead(400)
      response.end(request.url === '/unavailable' ? 'no' : '{}')
    })
  })
  // Collectors commonly keep idle connections open for a long time.
  collector.keepAliveTimeout = 0
  collectorPort = await listen(collector)
}

const discard = () => ({ export: (_: any, done: any) => done({ code: 0 }), shutdown: async () => {}, forceFlush: async () => {} })
const failing = () => ({ export: (_: any, done: any) => done({ code: 1, error: new Error('export') }), shutdown: async () => {} })

const work = async (tracer: any) => {
  await tracer.startActiveSpan('parent', async (parent: any) => {
    parent.setAttribute('a', 1).addEvent('event', { b: 2 })
    parent.recordException(new Error('recorded'))
    parent.addLink({ context: parent.spanContext() })
    await tracer.startActiveSpan('child', { kind: api.SpanKind.CLIENT }, async (child: any) => {
      await new Promise(setImmediate)
      child.setStatus({ code: api.SpanStatusCode.ERROR }).end()
    })
    parent.end()
  })
}

export const scenarios: Record<string, Scenario> = {}

const tracerProviders: Record<string, () => object> = {
  simple: () => ({ spanProcessors: [new trace.SimpleSpanProcessor({ exporter: discard() })] }),
  batch: () => ({ spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard(), scheduledDelayMillis: 5 })] }),
  'simple-export-fails': () => ({ spanProcessors: [new trace.SimpleSpanProcessor({ exporter: failing() })] }),
  'batch-export-fails': () => ({ spanProcessors: [new trace.BatchSpanProcessor({ exporter: failing(), scheduledDelayMillis: 5 })] }),
  'never-sampled': () => ({
    sampler: new trace.AlwaysOffSampler(),
    spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard() })],
  }),
  'ratio-sampled': () => ({
    sampler: new trace.ParentBasedSampler({ root: new trace.TraceIdRatioBasedSampler(0.5) }),
    spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard(), scheduledDelayMillis: 5 })],
  }),
  'queue-full': () => ({
    spanProcessors: [
      new trace.BatchSpanProcessor({ exporter: discard(), maxQueueSize: 1, maxExportBatchSize: 1, scheduledDelayMillis: 5 }),
    ],
  }),
  'async-resource': () => ({
    resource: resources.resourceFromAttributes({ a: new Promise((resolve) => setImmediate(resolve, 'b')) }),
    spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard(), scheduledDelayMillis: 5 })],
  }),
  'span-limits': () => ({
    spanLimits: { attributeCountLimit: 1, eventCountLimit: 1, linkCountLimit: 1, attributeValueLengthLimit: 1 },
    spanProcessors: [new trace.SimpleSpanProcessor({ exporter: discard() })],
  }),
}
for (const [name, options] of Object.entries(tracerProviders)) {
  let provider: any
  scenarios[`trace-${name}`] = {
    setup() {
      provider = new trace.TracerProvider(options())
    },
    async run() {
      await work(provider.getTracer('a'))
      await provider.forceFlush().catch(noop)
    },
    teardown: () => provider.shutdown().catch(noop),
  }
  scenarios[`trace-own-provider-${name}`] = {
    async run() {
      const own = new trace.TracerProvider(options())
      await work(own.getTracer('a'))
      await own.shutdown().catch(noop)
    },
  }
}

let shared: any
const withProvider = (run: (tracer: any) => unknown): Scenario => ({
  setup() {
    shared ??= new trace.TracerProvider({ spanProcessors: [new trace.SimpleSpanProcessor({ exporter: discard() })] })
  },
  run: () => run(shared.getTracer('shared')),
})
Object.assign(scenarios, {
  'trace-span-never-ended': withProvider((tracer) => void tracer.startSpan('a').setAttribute('a', 1)),
  'trace-span-used-after-end': withProvider((tracer) => {
    const span = tracer.startSpan('a')
    span.end()
    span.setAttribute('a', 1).addEvent('b')
    span.end()
  }),
  'trace-own-provider-pending-spans': {
    async run() {
      const provider = new trace.TracerProvider({ spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard() })] })
      const tracer = provider.getTracer('a')
      const open = tracer.startSpan('open')
      tracer.startSpan('ended').end()
      await provider.shutdown()
      open.end()
    },
  },
  'trace-own-provider-self-observed': {
    async run() {
      const selfObsMeterProvider = longLivedMeterProvider()
      const processor = new trace.BatchSpanProcessor({ exporter: discard(), selfObsMeterProvider })
      const provider = new trace.TracerProvider({ spanProcessors: [processor] })
      await work(provider.getTracer('a'))
      await provider.shutdown()
    },
  },
  'context-with': withProvider(async (tracer) => {
    const span = tracer.startSpan('a')
    const context = api.trace.setSpan(api.context.active(), span)
    await api.context.with(context, async () => {
      await new Promise(setImmediate)
      if (api.trace.getActiveSpan() !== span) throw new Error('Lost the context')
    })
    span.end()
  }),
  'context-attach': withProvider(async () => {
    const token = contextManager.attach(api.ROOT_CONTEXT.setValue(api.createContextKey('a'), {}))
    await new Promise(setImmediate)
    token[Symbol.dispose] ? token[Symbol.dispose]() : token.dispose()
  }),
  'context-abandoned-async-work': withProvider((tracer) =>
    tracer.startActiveSpan('a', (span: any) => {
      void new Promise(noop).then(noop)
      span.end()
    }),
  ),
  'baggage-propagation': withProvider(() => {
    const baggage = api.propagation.createBaggage({ a: { value: 'b' } })
    const carrier = {}
    api.propagation.inject(api.propagation.setBaggage(api.context.active(), baggage), carrier)
    api.propagation.extract(api.context.active(), carrier)
  }),
  'global-provider-replaced': {
    async run() {
      const provider = new trace.TracerProvider({ spanProcessors: [new trace.SimpleSpanProcessor({ exporter: discard() })] })
      api.trace.setGlobalTracerProvider(provider)
      await work(api.trace.getTracer('a'))
      api.trace.disable()
      await provider.shutdown()
    },
  },
})

const boundEmitter = new EventEmitter()
scenarios['context-bound-emitter-listeners'] = {
  setup: () => void contextManager.bind(api.ROOT_CONTEXT, boundEmitter),
  run() {
    const listener = () => {}
    boundEmitter.on('a', listener)
    boundEmitter.emit('a')
    boundEmitter.off('a', listener)
    boundEmitter.once('b', listener)
    boundEmitter.emit('b')
    boundEmitter.once('c', listener)
    boundEmitter.removeListener('c', listener)
    boundEmitter.prependListener('d', listener)
    boundEmitter.removeAllListeners('d')
  },
}

let meterProvider: any
let reader: any
const longLivedMeterProvider = () => {
  if (!meterProvider) {
    reader = new metrics.PeriodicExportingMetricReader({ exporter: discard(), exportIntervalMillis: 300_000 })
    meterProvider = new metrics.MeterProvider({ readers: [reader] })
  }
  return meterProvider
}
const withMeter = (run: (meter: any) => unknown): Scenario => ({
  setup: () => void longLivedMeterProvider(),
  async run() {
    await run(meterProvider.getMeter('a'))
    await reader.collect()
  },
})
Object.assign(scenarios, {
  'metrics-counter': withMeter((meter) => meter.createCounter('counter').add(1, { a: 'b' })),
  'metrics-up-down-counter': withMeter((meter) => meter.createUpDownCounter('up-down').add(-1)),
  'metrics-histogram': withMeter((meter) => meter.createHistogram('histogram').record(1, { a: 'b' })),
  'metrics-gauge': withMeter((meter) => meter.createGauge('gauge').record(1)),
  'metrics-observable-callback-removed': withMeter(async (meter) => {
    const gauge = meter.createObservableGauge('observable-gauge')
    const callback = (result: any) => result.observe(1, { a: 'b' })
    gauge.addCallback(callback)
    await reader.collect()
    gauge.removeCallback(callback)
  }),
  'metrics-observable-callback-throws': withMeter(async (meter) => {
    const counter = meter.createObservableCounter('observable-counter')
    const callback = () => {
      throw new Error('observe')
    }
    counter.addCallback(callback)
    await reader.collect()
    counter.removeCallback(callback)
  }),
  'metrics-batch-callback-removed': withMeter(async (meter) => {
    const instruments = [meter.createObservableGauge('batch-a'), meter.createObservableUpDownCounter('batch-b')]
    const callback = (result: any) => instruments.forEach((instrument) => result.observe(instrument, 1))
    meter.addBatchObservableCallback(callback, instruments)
    await reader.collect()
    meter.removeBatchObservableCallback(callback, instruments)
  }),
  'metrics-force-flush': withMeter(() => meterProvider.forceFlush()),
  'metrics-own-provider': {
    async run() {
      const provider = new metrics.MeterProvider({
        readers: [new metrics.PeriodicExportingMetricReader({ exporter: discard() })],
        views: [{ instrumentName: 'viewed', aggregation: { type: metrics.AggregationType.EXPONENTIAL_HISTOGRAM } }],
      })
      const meter = provider.getMeter('a')
      meter.createHistogram('viewed').record(1)
      meter.createObservableGauge('observed').addCallback((result: any) => result.observe(1))
      await provider.shutdown()
    },
  },
  'metrics-own-provider-export-fails': {
    async run() {
      const provider = new metrics.MeterProvider({
        readers: [new metrics.PeriodicExportingMetricReader({ exporter: { ...failing(), forceFlush: async () => {} } })],
      })
      provider.getMeter('a').createCounter('a').add(1)
      await provider.shutdown().catch(noop)
    },
  },
})

// The second reader is only read when somebody asks for it, like a Prometheus endpoint that is not scraped.
const twoReaders = (name: string, views: () => readonly object[], observable: boolean): Scenario => {
  let first: any
  let second: any
  let provider: any
  let counter: any
  return {
    setup() {
      const create = () => new metrics.PeriodicExportingMetricReader({ exporter: discard(), exportIntervalMillis: 300_000 })
      first = create()
      second = create()
      provider = new metrics.MeterProvider({ readers: [first, second], views: views() })
      const meter = provider.getMeter(name)
      if (observable) meter.createObservableGauge('requests').addCallback((result: any) => result.observe(1, { a: 'b' }))
      else counter = meter.createCounter('requests')
    },
    async run() {
      counter?.add(1, { a: 'b' })
      await first.collect()
    },
    teardown: () => provider.shutdown(),
  }
}
const renamed = () => [{ instrumentName: 'requests', name: 'renamed' }]
scenarios['metrics-idle-reader-counter'] = twoReaders('a', () => [], false)
scenarios['metrics-idle-reader-counter-view'] = twoReaders('b', renamed, false)
scenarios['metrics-idle-reader-gauge'] = twoReaders('c', () => [], true)
scenarios['metrics-idle-reader-gauge-view'] = twoReaders('d', renamed, true)

let deltaReader: any
let deltaProvider: any
scenarios['metrics-delta-changing-attributes'] = {
  setup() {
    const exporter = { ...discard(), selectAggregationTemporality: () => metrics.AggregationTemporality.DELTA }
    deltaReader = new metrics.PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 300_000 })
    deltaProvider = new metrics.MeterProvider({ readers: [deltaReader] })
  },
  async run() {
    deltaProvider.getMeter('a').createCounter('requests').add(1, { id: Math.random() })
    await deltaReader.collect()
  },
  teardown: () => deltaProvider.shutdown(),
}

const url = (path: string) => `http://127.0.0.1:${collectorPort}${path}`
const exportOnce = async (exporter: any) => {
  const provider = new trace.TracerProvider({ spanProcessors: [new trace.BatchSpanProcessor({ exporter })] })
  await work(provider.getTracer('a'))
  await provider.forceFlush().catch(noop)
}
const otlpEndings: Record<string, [path: string, options?: object]> = {
  success: ['/ok'],
  gzip: ['/ok', { compression: 'gzip' }],
  'status-400': ['/unavailable'],
  timeout: ['/wait', { timeoutMillis: 20 }],
  reset: ['/reset', { timeoutMillis: 20 }],
  'cut-reply': ['/cut', { timeoutMillis: 20 }],
}
for (const [name, [path, options]] of Object.entries(otlpEndings)) {
  let exporter: any
  scenarios[`otlp-http-${name}`] = {
    setup() {
      exporter = new OtlpHttp({ url: url(path), ...options })
    },
    run: () => exportOnce(exporter),
    teardown: () => exporter.shutdown(),
  }
}
Object.assign(scenarios, {
  'otlp-http-own-exporter': {
    async run() {
      const exporter = new OtlpHttp({ url: url('/ok') })
      await exportOnce(exporter)
      await exporter.shutdown()
    },
  },
  'otlp-http-own-exporter-no-keep-alive': {
    async run() {
      const exporter = new OtlpHttp({ url: url('/ok'), httpAgentOptions: { keepAlive: false } })
      await exportOnce(exporter)
      await exporter.shutdown()
    },
  },
  'otlp-proto-own-exporter-no-keep-alive': {
    async run() {
      const exporter = new OtlpProto({ url: url('/unavailable'), httpAgentOptions: { keepAlive: false } })
      await exportOnce(exporter)
      await exporter.shutdown()
    },
  },
  'otlp-grpc-own-exporter-unreachable': {
    async run() {
      const exporter = new OtlpGrpc({ url: 'http://127.0.0.1:1', timeoutMillis: 20 })
      await exportOnce(exporter)
      await exporter.shutdown()
    },
  },
  'otlp-metrics-own-exporter-no-keep-alive': {
    async run() {
      const exporter = new OtlpMetrics({ url: url('/ok'), httpAgentOptions: { keepAlive: false } })
      const provider = new metrics.MeterProvider({ readers: [new metrics.PeriodicExportingMetricReader({ exporter })] })
      provider.getMeter('a').createCounter('a').add(1)
      await provider.shutdown()
    },
  },
  'prometheus-own-exporter': {
    async run() {
      const exporter = new PrometheusExporter({ preventServerStart: true })
      const provider = new metrics.MeterProvider({ readers: [exporter] })
      provider.getMeter('a').createCounter('a').add(1)
      await exporter.collect()
      await provider.shutdown()
    },
  },
  'logs-own-provider': {
    async run() {
      const provider = new logs.LoggerProvider({
        processors: [new logs.SimpleLogRecordProcessor({ exporter: discard() }), new logs.BatchLogRecordProcessor({ exporter: discard() })],
      })
      provider.getLogger('a').emit({ body: 'a', attributes: { b: 'c' } })
      await provider.shutdown()
    },
  },
  'node-sdk-start-shutdown': {
    async run() {
      const sdk = new NodeSDK({
        autoDetectResources: false,
        contextManager,
        logRecordProcessors: [],
        metricReaders: [new metrics.PeriodicExportingMetricReader({ exporter: discard() })],
        spanProcessors: [new trace.BatchSpanProcessor({ exporter: discard() })],
      })
      sdk.start()
      await work(api.trace.getTracer('a'))
      api.metrics.getMeter('a').createCounter('a').add(1)
      await sdk.shutdown()
      api.trace.disable()
      api.metrics.disable()
      api.logs.disable()
      api.propagation.disable()
    },
  },
})

let logger: any
let loggerProvider: any
scenarios['logs-emit'] = {
  setup() {
    loggerProvider = new logs.LoggerProvider({
      processors: [new logs.BatchLogRecordProcessor({ exporter: discard(), scheduledDelayMillis: 5 })],
    })
    logger = loggerProvider.getLogger('a')
  },
  async run() {
    logger.emit({ body: 'a', severityNumber: api.SeverityNumber.INFO, exception: new Error('logged') })
    await loggerProvider.forceFlush()
  },
  teardown: () => loggerProvider.shutdown(),
}

let prometheus: any
let prometheusProvider: any
let prometheusPort: number
scenarios['prometheus-scrape'] = {
  async setup() {
    const probe = net.createServer()
    prometheusPort = await listen(probe)
    probe.close()
    await waitForClose(probe)
    prometheus = new PrometheusExporter({ port: prometheusPort, host: '127.0.0.1', preventServerStart: true })
    await prometheus.startServer()
    prometheusProvider = new metrics.MeterProvider({ readers: [prometheus] })
    prometheusProvider.getMeter('a').createCounter('a').add(1)
  },
  async run() {
    for (const path of ['/metrics', '/missing']) {
      const request = http.get({ port: prometheusPort, host: '127.0.0.1', path, agent: false })
      const response = await nextEvent(request, 'response')
      await waitForClose(response.resume())
    }
  },
  teardown: () => prometheusProvider.shutdown(),
}
