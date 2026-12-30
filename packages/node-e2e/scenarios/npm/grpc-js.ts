import { writeFileSync } from 'node:fs'
import http2 from 'node:http2'
import net from 'node:net'
import { pipeline, Readable } from 'node:stream'
import { cert, key } from '../../src/certificate.ts'
import { callback, listen, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const packages = { '@grpc/grpc-js': '1.14.7' }

let grpc: any
let Client: any
let server: any
let address: string
let client: any
let sessions: http2.ServerHttp2Session[] = []

const method = (path: string, requestStream: boolean, responseStream: boolean) => ({
  path,
  requestStream,
  responseStream,
  requestSerialize: (value: any) => {
    if (value === 'invalid') throw new Error('serialize')
    return Buffer.from(JSON.stringify(value))
  },
  requestDeserialize: (value: Buffer) => JSON.parse(value.toString()),
  responseSerialize: (value: any) => Buffer.from(JSON.stringify(value)),
  responseDeserialize: (value: Buffer) => JSON.parse(value.toString()),
})
const service = {
  Unary: method('/test.Test/Unary', false, false),
  ClientStream: method('/test.Test/ClientStream', true, false),
  ServerStream: method('/test.Test/ServerStream', false, true),
  Bidi: method('/test.Test/Bidi', true, true),
}

// The request tells the server how to behave.
const implementation = {
  Unary(call: any, done: any) {
    const { request } = call
    if (request === 'error') return done({ code: grpc.status.INVALID_ARGUMENT, details: 'error' })
    if (request === 'throw') throw new Error('handler')
    if (request === 'wait') return call.once('cancelled', () => done({ code: grpc.status.CANCELLED }))
    if (request === 'large') return done(null, 'x'.repeat(5_000_000))
    if (request === 'medium') return done(null, 'x'.repeat(100_000))
    if (request === 'metadata') {
      const metadata = new grpc.Metadata()
      metadata.set('a', 'b')
      call.sendMetadata(metadata)
      return done(null, 'ok', metadata)
    }
    if (request === 'disconnect') return void sessions.at(-1)!.destroy()
    if (request?.failures) {
      const attempt = Number(call.metadata.get('grpc-previous-rpc-attempts')[0] ?? 0)
      if (attempt < request.failures) return done({ code: grpc.status.UNAVAILABLE, details: 'retry' })
    }
    done(null, request)
  },
  ClientStream(call: any, done: any) {
    let count = 0
    call.on('data', (data: any) => {
      count++
      if (data === 'error') done({ code: grpc.status.ABORTED, details: 'error' })
      if (data === 'early') done(null, count)
      if (data === 'disconnect') sessions.at(-1)!.destroy()
    })
    call.on('end', () => done(null, count))
    call.on('error', noop)
  },
  ServerStream(call: any) {
    call.on('error', noop)
    const { request } = call
    if (request === 'error') return call.emit('error', { code: grpc.status.ABORTED, details: 'stream' })
    if (request === 'pipeline') {
      const source = new Readable({ read() {} })
      pipeline(source, call, noop)
      return void source.destroy(new Error('source'))
    }
    if (request === 'throw') throw new Error('handler')
    if (request === 'wait') return
    if (request === 'endless') {
      const write = () => {
        if (call.cancelled || call.destroyed) return
        if (call.write('x'.repeat(10_000))) setImmediate(write)
        else call.once('drain', write)
      }
      return write()
    }
    if (request === 'disconnect') {
      call.write(1)
      return setImmediate(() => sessions.at(-1)!.destroy())
    }
    call.write(1)
    call.write(2)
    call.end()
  },
  Bidi(call: any) {
    call.on('error', noop)
    call.on('data', (data: any) => {
      if (data === 'error') call.emit('error', { code: grpc.status.ABORTED, details: 'stream' })
      else if (data === 'finish') call.end()
      else if (data === 'disconnect') sessions.at(-1)!.destroy()
      else call.write(data)
    })
    call.on('end', () => call.end())
  },
}

const bind = (current: any, credentials: any, port = 0): Promise<number> =>
  callback((done) => current.bindAsync(`127.0.0.1:${port}`, credentials, done))

const createServer = async (options: object = {}, credentials = grpc.ServerCredentials.createInsecure()) => {
  const current = new grpc.Server(options)
  current.addService(service, implementation)
  return { current, port: await bind(current, credentials) }
}

const unary = (current: any, request: any, ...options: any[]): Promise<any> => callback((done) => current.Unary(request, ...options, done))

const expectCode = async (start: () => Promise<unknown>, code: number) => {
  let result: any
  try {
    result = await start()
  } catch (error: any) {
    if (error.code === code) return
    throw error
  }
  throw new Error(`Expected status ${code}, got ${JSON.stringify(result).slice(0, 100)}`)
}

// Resolves with the final status of a streaming call.
const finished = (call: any): Promise<any> => {
  call.on('error', noop)
  return new Promise((resolve) => call.once('status', resolve))
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  grpc = await importPackage('@grpc/grpc-js')
  grpc.setLogVerbosity(grpc.logVerbosity.NONE)
  Client = grpc.makeGenericClientConstructor(service, 'Test')
  const started = await createServer()
  server = started.current
  // No public API gives access to the sessions, and connection loss has to be tested.
  for (const http2Server of server.http2Servers.keys()) {
    http2Server.on('session', (session: http2.ServerHttp2Session) => {
      sessions.push(session)
      session.once('close', () => (sessions = sessions.filter((item) => item !== session)))
    })
  }
  address = `127.0.0.1:${started.port}`
  client = new Client(address, grpc.credentials.createInsecure())
}

const deadline = (milliseconds: number) => ({ deadline: Date.now() + milliseconds })

const passThrough = (options: any, nextCall: any) =>
  new grpc.InterceptingCall(nextCall(options), {
    start(metadata: any, listener: any, next: any) {
      next(metadata, {
        onReceiveMetadata: (value: any, nextValue: any) => nextValue(value),
        onReceiveMessage: (value: any, nextValue: any) => nextValue(value),
        onReceiveStatus: (value: any, nextValue: any) => nextValue(value),
      })
    },
    sendMessage: (message: any, next: any) => next(message),
    halfClose: (next: any) => next(),
    cancel: (next: any) => next(),
  })

const run = (cycle: () => Promise<unknown>): Scenario => ({ run: cycle })

// Calls on one long-lived channel, and on a channel per call.
const calls: Record<string, (current: any) => Promise<unknown>> = {
  unary: (current) => unary(current, 'a'),
  'unary-metadata': async (current) => {
    const metadata = new grpc.Metadata()
    metadata.set('a', 'b')
    const call = current.Unary('metadata', metadata, noop)
    call.on('metadata', noop)
    await finished(call)
  },
  'unary-deadline-unused': (current) => unary(current, 'a', deadline(300_000)),
  'unary-deadline-exceeded': (current) => expectCode(() => unary(current, 'wait', deadline(20)), grpc.status.DEADLINE_EXCEEDED),
  'unary-deadline-passed': (current) => expectCode(() => unary(current, 'a', deadline(-1000)), grpc.status.DEADLINE_EXCEEDED),
  'unary-error': (current) => expectCode(() => unary(current, 'error'), grpc.status.INVALID_ARGUMENT),
  'unary-handler-throws': (current) => expectCode(() => unary(current, 'throw'), grpc.status.UNKNOWN),
  'unary-message-too-large': (current) => expectCode(() => unary(current, 'large'), grpc.status.RESOURCE_EXHAUSTED),
  'unary-medium-message': (current) => unary(current, 'medium'),
  'unary-serialize-error': (current) => expectCode(() => unary(current, 'invalid'), grpc.status.INTERNAL),
  'unary-cancel-immediately': (current) =>
    expectCode(() => callback((done) => current.Unary('wait', done).cancel()), grpc.status.CANCELLED),
  'unary-cancel-later': (current) =>
    expectCode(
      () =>
        callback((done) => {
          const call = current.Unary('wait', done)
          current.waitForReady(Date.now() + 5000, () => setImmediate(() => call.cancel()))
        }),
      grpc.status.CANCELLED,
    ),
  'unary-interceptor': (current) => unary(current, 'a', { interceptors: [passThrough] }),
  'unary-interceptor-cancel': (current) =>
    expectCode(() => callback((done) => current.Unary('wait', { interceptors: [passThrough] }, done).cancel()), grpc.status.CANCELLED),
  'unary-call-credentials': (current) =>
    expectCode(
      () =>
        unary(current, 'a', {
          credentials: grpc.credentials.createFromMetadataGenerator((_: any, done: any) => done(new Error('no token'))),
        }),
      grpc.status.UNKNOWN,
    ),
  'client-stream': (current) =>
    callback((done) => {
      const call = current.ClientStream(done)
      call.write(1)
      call.write(2)
      call.end()
    }),
  'client-stream-cancel': (current) =>
    expectCode(
      () =>
        callback((done) => {
          const call = current.ClientStream(done)
          call.write(1, () => call.cancel())
        }),
      grpc.status.CANCELLED,
    ),
  'client-stream-destroy': async (current) => {
    const call = current.ClientStream(noop)
    call.write(1)
    call.cancel()
    call.destroy()
    await finished(call)
  },
  'client-stream-server-error': (current) =>
    expectCode(() => callback((done) => current.ClientStream(done).write('error')), grpc.status.ABORTED),
  'client-stream-server-ends-early': (current) => callback((done) => current.ClientStream(done).write('early')),
  'client-stream-deadline': (current) =>
    expectCode(() => callback((done) => current.ClientStream(deadline(20), done).write(1)), grpc.status.DEADLINE_EXCEEDED),
  'server-stream': async (current) => {
    const call = current.ServerStream('a')
    const status = finished(call.resume())
    if ((await status).code !== grpc.status.OK) throw new Error('Expected OK')
  },
  'server-stream-iterate': async (current) => {
    const call = current.ServerStream('a')
    const status = finished(call)
    for await (const _ of call) {
    }
    await status
  },
  'server-stream-iterate-early-exit': async (current) => {
    const call = current.ServerStream('endless')
    const status = finished(call)
    for await (const _ of call) break
    call.cancel()
    await status
  },
  'server-stream-cancel': async (current) => {
    const call = current.ServerStream('endless')
    const status = finished(call)
    await nextEvent(call, 'data')
    call.cancel()
    await status
  },
  'server-stream-cancel-paused': async (current) => {
    const call = current.ServerStream('endless')
    const status = finished(call)
    await nextEvent(call, 'readable')
    call.cancel()
    await status
  },
  'server-stream-error': async (current) => {
    await finished(current.ServerStream('error').resume())
  },
  // The client only gets a status because of its deadline.
  'server-stream-pipeline-source-fails': async (current) => {
    await finished(current.ServerStream('pipeline', deadline(100)).resume())
  },
  'server-stream-throws': async (current) => {
    await finished(current.ServerStream('throw').resume())
  },
  'server-stream-deadline': async (current) => {
    await finished(current.ServerStream('wait', deadline(20)).resume())
  },
  bidi: async (current) => {
    const call = current.Bidi()
    const status = finished(call.resume())
    call.write(1)
    call.write(2)
    call.end()
    await status
  },
  'bidi-ping-pong': async (current) => {
    const call = current.Bidi()
    const status = finished(call)
    for (let index = 0; index < 5; index++) {
      call.write(index)
      await nextEvent(call, 'data')
    }
    call.end()
    await status
  },
  'bidi-cancel': async (current) => {
    const call = current.Bidi()
    const status = finished(call)
    call.write(1)
    await nextEvent(call, 'data')
    call.cancel()
    await status
  },
  'bidi-server-ends': async (current) => {
    const call = current.Bidi()
    const status = finished(call.resume())
    call.write('finish')
    await status
  },
  'bidi-server-error': async (current) => {
    const call = current.Bidi()
    const status = finished(call.resume())
    call.write('error')
    await status
  },
  'bidi-interceptor': async (current) => {
    const call = current.Bidi({ interceptors: [passThrough] })
    const status = finished(call.resume())
    call.write(1)
    call.end()
    await status
  },
}

export const scenarios: Record<string, Scenario> = {}
for (const [name, call] of Object.entries(calls)) {
  scenarios[name] = run(() => call(client))
  scenarios[`own-channel-${name}`] = run(async () => {
    const current = new Client(address, grpc.credentials.createInsecure())
    await call(current)
    current.close()
  })
}

// Lose the connection of a long-lived channel. It reconnects for the next cycle.
const disconnect = (start: (current: any) => any): Scenario => {
  let current: any
  return {
    setup() {
      current = new Client(address, grpc.credentials.createInsecure(), {
        'grpc.use_local_subchannel_pool': 1,
        'grpc.initial_reconnect_backoff_ms': 100,
      })
    },
    async run() {
      await callback((done) => current.waitForReady(Date.now() + 10_000, done))
      await finished(start(current))
    },
    teardown: () => current.close(),
  }
}
scenarios['disconnect-unary'] = disconnect((current) => current.Unary('disconnect', noop))
scenarios['disconnect-client-stream'] = disconnect((current) => {
  const call = current.ClientStream(noop)
  call.write('disconnect')
  return call
})
scenarios['disconnect-server-stream'] = disconnect((current) => current.ServerStream('disconnect').resume())
scenarios['disconnect-bidi'] = disconnect((current) => {
  const call = current.Bidi().resume()
  call.write('disconnect')
  return call
})

const serviceConfig = JSON.stringify({
  loadBalancingConfig: [{ round_robin: {} }],
  methodConfig: [
    {
      name: [{ service: 'test.Test', method: 'Unary' }],
      retryPolicy: {
        maxAttempts: 4,
        initialBackoff: '0.001s',
        maxBackoff: '0.01s',
        backoffMultiplier: 1,
        retryableStatusCodes: ['UNAVAILABLE'],
      },
    },
  ],
  retryThrottling: { maxTokens: 1000, tokenRatio: 1 },
})
const hedgingConfig = JSON.stringify({
  methodConfig: [
    { name: [{ service: 'test.Test' }], hedgingPolicy: { maxAttempts: 3, hedgingDelay: '0.001s', nonFatalStatusCodes: ['UNAVAILABLE'] } },
  ],
})
const channelOptions: Record<string, object> = {
  retry: { 'grpc.service_config': serviceConfig },
  'retry-disabled': { 'grpc.enable_retries': 0 },
  hedging: { 'grpc.service_config': hedgingConfig },
  'local-pool': { 'grpc.use_local_subchannel_pool': 1 },
  'no-channelz': { 'grpc.enable_channelz': 0 },
  keepalive: { 'grpc.keepalive_time_ms': 100, 'grpc.keepalive_timeout_ms': 5000, 'grpc.keepalive_permit_without_calls': 1 },
  compression: { 'grpc.default_compression_algorithm': 2 },
  'outlier-detection': {
    'grpc.service_config': JSON.stringify({
      loadBalancingConfig: [{ outlier_detection: { interval: '1s', child_policy: [{ round_robin: {} }], success_rate_ejection: {} } }],
    }),
  },
  'weighted-round-robin': { 'grpc.service_config': JSON.stringify({ loadBalancingConfig: [{ weighted_round_robin: {} }] }) },
}
for (const [name, options] of Object.entries(channelOptions)) {
  let current: any
  const requests = async (target: any) => {
    await unary(target, 'a')
    if (name === 'retry') await unary(target, { failures: 2 })
    if (name === 'retry') await expectCode(() => unary(target, { failures: 10 }), grpc.status.UNAVAILABLE)
    if (name === 'retry') await expectCode(() => unary(target, { failures: 10 }, deadline(3)), grpc.status.UNAVAILABLE).catch(noop)
    await calls['server-stream-cancel'](target)
    await calls['unary-error'](target)
  }
  scenarios[`options-${name}`] = {
    setup() {
      current = new Client(address, grpc.credentials.createInsecure(), options)
    },
    run: () => requests(current),
    teardown: () => current.close(),
  }
  scenarios[`own-channel-options-${name}`] = run(async () => {
    const own = new Client(address, grpc.credentials.createInsecure(), options)
    await requests(own)
    own.close()
  })
}

Object.assign(scenarios, {
  'channel-never-used': run(async () => new Client(address, grpc.credentials.createInsecure()).close()),
  'channel-close-while-connecting': run(async () => {
    const current = new Client(address, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    const call = current.Unary('a', noop)
    const status = finished(call)
    current.close()
    await status
  }),
  'channel-close-during-call': run(async () => {
    const current = new Client(address, grpc.credentials.createInsecure())
    const call = current.ServerStream('a').resume()
    const status = finished(call)
    await nextEvent(call, 'metadata')
    current.close()
    await status
  }),
  'channel-unreachable': run(async () => {
    const current = new Client('127.0.0.1:1', grpc.credentials.createInsecure())
    await expectCode(() => unary(current, 'a'), grpc.status.UNAVAILABLE)
    current.close()
  }),
  'channel-name-not-found': run(async () => {
    const current = new Client('unix:./grpc-missing.sock', grpc.credentials.createInsecure())
    await expectCode(() => unary(current, 'a'), grpc.status.UNAVAILABLE)
    current.close()
  }),
  'channel-localhost': run(async () => {
    const current = new Client(`dns:localhost:${address.split(':')[1]}`, grpc.credentials.createInsecure())
    await unary(current, 'a')
    current.close()
  }),
  'channel-several-addresses': run(async () => {
    const current = new Client(`ipv4:127.0.0.1:1,${address}`, grpc.credentials.createInsecure())
    await unary(current, 'a')
    current.close()
  }),
  'channel-wait-for-ready-timeout': run(async () => {
    const current = new Client('127.0.0.1:1', grpc.credentials.createInsecure())
    await new Promise((resolve) => current.waitForReady(Date.now() + 20, resolve))
    current.close()
  }),
  'channel-shared-by-clients': run(async () => {
    const channel = new grpc.Channel(address, grpc.credentials.createInsecure(), {})
    const [first, second] = [0, 1].map(() => new Client(address, grpc.credentials.createInsecure(), { channelOverride: channel }))
    await Promise.all([unary(first, 'a'), unary(second, 'a')])
    channel.close()
  }),
  'client-on-shared-channel': run(async () => {
    const current = new Client(address, grpc.credentials.createInsecure(), { channelOverride: client.getChannel() })
    await unary(current, 'a')
  }),
  'watch-connectivity-state': run(async () => {
    const channel = client.getChannel()
    await new Promise((resolve) => channel.watchConnectivityState(channel.getConnectivityState(false), Date.now() + 5, resolve))
  }),
  unimplemented: run(async () => {
    const Other = grpc.makeGenericClientConstructor({ Missing: method('/test.Test/Missing', false, false) }, 'Other')
    const current = new Other(address, grpc.credentials.createInsecure())
    await expectCode(() => callback((done) => current.Missing('a', done)), grpc.status.UNIMPLEMENTED)
    current.close()
  }),
  'server-start-shutdown': run(async () => {
    const { current } = await createServer()
    await callback((done) => current.tryShutdown(done))
  }),
  'server-try-shutdown-with-client': run(async () => {
    const { current, port } = await createServer()
    const own = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    await unary(own, 'a')
    await callback((done) => current.tryShutdown(done))
    own.close()
  }),
  'server-force-shutdown': run(async () => {
    const { current, port } = await createServer()
    const own = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    const call = own.ServerStream('endless')
    const status = finished(call)
    await nextEvent(call, 'data')
    current.forceShutdown()
    await status
    own.close()
  }),
  'server-force-shutdown-no-channelz': run(async () => {
    const { current, port } = await createServer({ 'grpc.enable_channelz': 0 })
    const own = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    await unary(own, 'a')
    current.forceShutdown()
    own.close()
  }),
  'channel-close-before-connecting': run(async () => {
    const current = new Client(address, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    current.getChannel().getConnectivityState(true)
    current.close()
  }),
  'server-limits': run(async () => {
    const { current, port } = await createServer({
      'grpc.max_connection_age_ms': 60_000,
      'grpc.max_connection_idle_ms': 60_000,
      'grpc.keepalive_time_ms': 60_000,
    })
    const own = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    await unary(own, 'a')
    own.close()
    await callback((done) => current.tryShutdown(done))
  }),
  'server-bind-unbind': run(async () => {
    const port = await bind(server, grpc.ServerCredentials.createInsecure())
    server.unbind(`127.0.0.1:${port}`)
  }),
  'server-bind-port-in-use': run(async () => {
    const current = new grpc.Server()
    await bind(current, grpc.ServerCredentials.createInsecure(), Number(address.split(':')[1])).then(
      () => Promise.reject(new Error('Expected the bind to fail')),
      noop,
    )
    current.forceShutdown()
  }),
  'server-interceptor': run(async () => {
    const { current, port } = await createServer({
      interceptors: [
        (_: any, call: any) => new grpc.ServerInterceptingCall(call, { sendStatus: (status: any, next: any) => next(status) }),
      ],
    })
    const own = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    await unary(own, 'a')
    own.close()
    await callback((done) => current.tryShutdown(done))
  }),
  'server-tcp-client-disconnects': run(async () => {
    const socket = net.connect(Number(address.split(':')[1]), '127.0.0.1')
    await nextEvent(socket, 'connect')
    socket.destroy()
    await waitForClose(socket)
  }),
})

// Handlers often call other services and pass their own call as the parent.
let parent: any
let parentServer: any
let parentClient: any
scenarios['parent-call-long-lived'] = {
  async setup() {
    parentServer = new grpc.Server()
    const started = new Promise((resolve) => {
      parentServer.addService(service, {
        ...implementation,
        Bidi(call: any) {
          call.on('error', noop)
          call.on('data', async (data: any) => {
            await unary(client, data, { parent: call })
            call.write(data)
          })
          call.on('end', () => call.end())
          resolve(undefined)
        },
      })
    })
    const port = await bind(parentServer, grpc.ServerCredentials.createInsecure())
    parentClient = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure())
    parent = parentClient.Bidi()
    parent.on('error', noop)
    parent.write(1)
    await started
    await nextEvent(parent, 'data')
  },
  async run() {
    parent.write(1)
    await nextEvent(parent, 'data')
  },
  teardown() {
    parent.cancel()
    parentClient.close()
    parentServer.forceShutdown()
  },
}

let tlsServer: any
let tlsAddress: string
let tlsPromise: Promise<void> | undefined
const startTls = () =>
  (tlsPromise ??= (async () => {
    writeFileSync('grpc-cert.pem', cert)
    writeFileSync('grpc-key.pem', key)
    const credentials = grpc.ServerCredentials.createSsl(null, [{ cert_chain: Buffer.from(cert), private_key: Buffer.from(key) }])
    const started = await createServer({}, credentials)
    tlsServer = started.current
    tlsAddress = `127.0.0.1:${started.port}`
  })())
const stopTls = () => {
  tlsPromise = undefined
  tlsServer.forceShutdown()
}
const tlsScenario = (cycle: () => Promise<unknown>): Scenario => ({
  setup: startTls,
  run: cycle,
  teardown: stopTls,
})
const tlsClient = (credentials: any) =>
  new Client(tlsAddress, credentials, { 'grpc.ssl_target_name_override': 'localhost', 'grpc.use_local_subchannel_pool': 1 })
Object.assign(scenarios, {
  'tls-channel': tlsScenario(async () => {
    const current = tlsClient(grpc.credentials.createSsl(Buffer.from(cert)))
    await unary(current, 'a')
    current.close()
  }),
  'tls-untrusted': tlsScenario(async () => {
    const current = tlsClient(grpc.credentials.createSsl())
    await expectCode(() => unary(current, 'a'), grpc.status.UNAVAILABLE)
    current.close()
  }),
  'tls-call-credentials': tlsScenario(async () => {
    const callCredentials = grpc.credentials.createFromMetadataGenerator((_: any, done: any) => done(null, new grpc.Metadata()))
    const current = tlsClient(grpc.credentials.combineChannelCredentials(grpc.credentials.createSsl(Buffer.from(cert)), callCredentials))
    await unary(current, 'a')
    await unary(current, 'a', { credentials: callCredentials })
    current.close()
  }),
  'tls-server': tlsScenario(async () => {
    const credentials = grpc.ServerCredentials.createSsl(null, [{ cert_chain: Buffer.from(cert), private_key: Buffer.from(key) }])
    const { current } = await createServer({}, credentials)
    await callback((done) => current.tryShutdown(done))
  }),
})

// Certificate provider that outlives channels and servers.
let provider: any
let sharedServerCredentials: any
scenarios['certificate-provider-channel'] = {
  async setup() {
    await startTls()
    provider = new grpc.experimental.FileWatcherCertificateProvider({ caCertificateFile: 'grpc-cert.pem', refreshIntervalMs: 60_000 })
  },
  async run() {
    const current = tlsClient(grpc.experimental.createCertificateProviderChannelCredentials(provider, null))
    await unary(current, 'a')
    current.close()
  },
  teardown: stopTls,
}
scenarios['server-credentials-shared'] = {
  setup() {
    sharedServerCredentials = grpc.ServerCredentials.createSsl(null, [{ cert_chain: Buffer.from(cert), private_key: Buffer.from(key) }])
  },
  async run() {
    const { current } = await createServer({}, sharedServerCredentials)
    await callback((done) => current.tryShutdown(done))
  },
}
scenarios['server-credentials-shared-port-in-use'] = {
  setup: () => scenarios['server-credentials-shared'].setup!(),
  async run() {
    const current = new grpc.Server()
    await bind(current, sharedServerCredentials, Number(address.split(':')[1])).then(
      () => Promise.reject(new Error('Expected the bind to fail')),
      noop,
    )
    current.forceShutdown()
  },
}

let plainServer: net.Server
scenarios['channel-to-other-protocol'] = {
  async setup() {
    plainServer = net.createServer((socket) => {
      socket.on('error', noop)
      socket.resume().end('no http2')
    })
    await listen(plainServer)
  },
  async run() {
    const { port } = plainServer.address() as net.AddressInfo
    const current = new Client(`127.0.0.1:${port}`, grpc.credentials.createInsecure(), { 'grpc.use_local_subchannel_pool': 1 })
    await expectCode(() => unary(current, 'a', deadline(200)), grpc.status.UNAVAILABLE).catch(noop)
    current.close()
  },
  teardown: () => void plainServer.close(),
}
