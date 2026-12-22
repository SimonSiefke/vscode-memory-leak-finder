import diagnosticsChannel from 'node:diagnostics_channel'
import { once } from 'node:events'
import { expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, redisPackages, startRedis } from './helpers/databaseServers.ts'

export const packages = { ioredis: '6.2.0', ...redisPackages }

let Redis: any
let port = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let shared: any
let sharedProxied: any
let closedPort = 0

const create = (options: object = {}) => new Redis({ port, host: '127.0.0.1', ...options }).on('error', noop)

const createProxied = (options: object = {}) => create({ port: proxy.port, retryStrategy: () => 1, ...options })

const disconnect = async (client: any) => {
  if (client.status === 'end') return
  const ended = nextEvent(client, 'end')
  client.disconnect()
  await ended
}

const quit = async (client: any) => {
  const ended = nextEvent(client, 'end')
  await client.quit()
  await ended
}

const blocked = async (client: any, start: () => Promise<unknown>): Promise<{ pending: Promise<unknown> }> => {
  const id = await client.client('ID')
  const pending = start()
  pending.catch(noop)
  while (!/ flags=\S*b/.test(await shared.client('LIST', 'ID', id))) {}
  return { pending }
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Redis } = await importPackage('ioredis'))
  port = await startRedis()
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  shared = create()
  sharedProxied = createProxied()
  shared.defineCommand('sharedScript', { numberOfKeys: 1, lua: 'return {KEYS[1],ARGV[1]}' })
  const pipeline = shared.pipeline()
  for (let i = 0; i < 100; i++) pipeline.set(`scan:${i}`, i).hset('scan-hash', i, i).sadd('scan-set', i).zadd('scan-zset', i, i)
  await pipeline.exec()
  await sharedProxied.ping()
}

const connections: Record<string, { options?: object; before?: (client: any) => unknown }> = {
  plain: {},
  resp2: { options: { protocol: 2 } },
  'resp3-mapping': { options: { replyMapping: 'resp3' } },
  'offline-queue': { options: { lazyConnect: true }, before: (client) => client.set('a', 1) },
  'no-ready-check': { options: { enableReadyCheck: false } },
  timeouts: { options: { commandTimeout: 60_000, socketTimeout: 60_000, connectTimeout: 60_000, keepAlive: 1000 } },
  'key-prefix': { options: { keyPrefix: 'prefix:', connectionName: 'name', db: 2 } },
  'maintenance-disabled': { options: { maintNotifications: 'disabled' } },
  'auto-pipelining': { options: { enableAutoPipelining: true }, before: (client) => Promise.all([client.get('a'), client.get('b')]) },
  scripts: { options: { scripts: { own: { lua: 'return 1', numberOfKeys: 0 } } }, before: (client) => client.own() },
  subscriber: { before: (client) => client.subscribe('a', 'b') },
  'subscriber-resp2': { options: { protocol: 2 }, before: (client) => client.psubscribe('a*') },
}

const endings: Record<string, (client: any) => Promise<unknown>> = {
  quit,
  disconnect,
  'disconnect-pending': async (client) => {
    const pending = Promise.allSettled([client.ping(), client.ping()])
    await disconnect(client)
    await pending
  },
  'killed-by-server': async (client) => {
    client.options.retryStrategy = null
    const ended = nextEvent(client, 'end')
    await shared.client('KILL', 'ID', await getId(client))
    await ended
  },
}
const ids = new WeakMap<object, string>()
const getId = async (client: any) => ids.get(client)

export const scenarios: Record<string, Scenario> = {}

for (const [connection, { before, options }] of Object.entries(connections)) {
  for (const [ending, end] of Object.entries(endings)) {
    scenarios[`client-${connection}-${ending}`] = {
      run: async () => {
        const client = create(options)
        if (client.status !== 'ready' && !options?.hasOwnProperty('lazyConnect')) await once(client, 'ready')
        if (ending === 'killed-by-server') ids.set(client, await client.client('ID'))
        await before?.(client)
        await end(client)
      },
    }
  }
}

const cutAndReconnect = async (client: any) => {
  const ready = nextEvent(client, 'ready')
  proxy.cut()
  await ready
}

const operations: Record<string, (client: any) => Promise<unknown>> = {
  commands: async (client) => {
    await client.set('a', 'b', 'EX', 10)
    await client.get('a')
    await client.getBuffer('a')
    await client.hset('hash', { a: 1, b: 2 })
    await client.hgetall('hash')
  },
  callback: (client) => new Promise((resolve) => client.get('a', resolve)),
  call: (client) => client.call('GET', 'a'),
  'command-error': (client) => expectError(() => client.hget('scan:1', 'a')),
  'unknown-command': (client) => expectError(() => client.call('NOPE')),
  pipeline: (client) => client.pipeline().set('a', 1).get('a').hget('a', 'b').exec(),
  'pipeline-discarded': async (client) => void client.pipeline().set('a', 1).get('a'),
  'pipeline-array': (client) =>
    client
      .pipeline([
        ['get', 'a'],
        ['get', 'b'],
      ])
      .exec(),
  multi: (client) => client.multi().set('a', 1).get('a').exec(),
  'multi-exec-abort': (client) => expectError(() => client.multi().call('NOPE').set('a', 1).exec()),
  'multi-inline-discard': async (client) => {
    await client.multi({ pipeline: false })
    await client.set('a', 1)
    await client.discard()
  },
  'multi-inline-exec': async (client) => {
    await client.multi({ pipeline: false })
    await client.set('a', 1)
    await client.exec()
  },
  'watch-changed': async (client) => {
    await client.watch('watched')
    await shared.incr('watched')
    await client.multi().set('watched', 1).exec()
  },
  'watch-unwatch': async (client) => {
    await client.watch('watched')
    await client.unwatch()
  },
  'script-shared': (client) => client.eval('return ARGV[1]', 0, 'a'),
  'script-error': (client) => expectError(() => client.eval('return redis.error_reply("stop")', 0)),
  'script-define-same-name': async (client) => {
    client.defineCommand('again', { numberOfKeys: 0, lua: 'return 1' })
    await client.again()
  },
  'script-flushed': async (client) => {
    client.defineCommand('flushed', { numberOfKeys: 0, lua: 'return 2' })
    await client.flushed()
    await client.script('FLUSH')
    await client.flushed()
  },
  'script-pipeline': async (client) => {
    client.defineCommand('piped', { numberOfKeys: 0, lua: 'return 3' })
    await client.pipeline().piped().piped().exec()
  },
  'subscribe-unsubscribe': async (client) => {
    await client.subscribe('news')
    const message = nextEvent(client, 'message')
    await shared.publish('news', 'x')
    await message
    await client.unsubscribe('news')
  },
  'subscribe-unique-unsubscribe-all': async (client) => {
    const name = `news-${counter++}`
    await client.subscribe(name, `${name}-b`)
    await client.unsubscribe()
  },
  'psubscribe-punsubscribe': async (client) => {
    const pattern = `pattern-${counter++}-*`
    await client.psubscribe(pattern)
    const message = nextEvent(client, 'pmessage')
    await shared.publish(pattern.replace('*', 'a'), 'x')
    await message
    await client.punsubscribe(pattern)
  },
  'ssubscribe-sunsubscribe': async (client) => {
    const name = `shard-${counter++}`
    await client.ssubscribe(name)
    await client.sunsubscribe(name)
  },
  'scan-stream': async (client) => {
    for await (const keys of client.scanStream({ match: 'scan:*', count: 10 })) keys.length
  },
  'scan-stream-break': async (client) => {
    for await (const keys of client.scanStream({ match: 'scan:*', count: 10 })) if (keys) break
  },
  'scan-stream-destroy': async (client) => {
    const stream = client.scanStream({ count: 10 })
    stream.resume()
    await nextEvent(stream, 'data')
    stream.destroy()
    await nextEvent(stream, 'close')
  },
  'scan-stream-close': async (client) => {
    const stream = client.scanStream({ count: 10 })
    stream.once('data', () => stream.close())
    await nextEvent(stream, 'close')
  },
  'scan-stream-error': async (client) => {
    const stream = client.hscanStream('scan:1')
    const error = nextEvent(stream, 'error')
    stream.resume()
    await error
    stream.destroy()
  },
  'scan-streams-of-types': async (client) => {
    for (const stream of [client.hscanStream('scan-hash'), client.sscanStream('scan-set'), client.zscanBufferStream('scan-zset')]) {
      for await (const values of stream) values.length
    }
  },
  'blocking-command-timeout': (client) => client.blpop('missing', 0.01),
  'blocking-command-client-timeout': (client) => client.blpop('missing', 0.001),
  'client-caching': async (client) => {
    await client.client('TRACKING', 'ON')
    await client.get('tracked')
    await shared.set('tracked', 1)
    await client.client('TRACKING', 'OFF')
  },
  'select-database': async (client) => {
    await client.select(3)
    await client.select(0)
  },
  'select-invalid-database': (client) => expectError(() => client.select(999)),
  'stream-read': async (client) => {
    await client.xadd('stream', 'MAXLEN', 10, '*', 'a', 'b')
    await client.xread('COUNT', 1, 'BLOCK', 10, 'STREAMS', 'stream', '0')
  },
  'consumer-group': async (client) => {
    const group = `group-${counter++}`
    await client.xgroup('CREATE', 'group-stream', group, '$', 'MKSTREAM')
    await client.xadd('group-stream', 'MAXLEN', 10, '*', 'a', 'b')
    await client.xreadgroup('GROUP', group, 'me', 'COUNT', 1, 'STREAMS', 'group-stream', '>')
    await client.xgroup('DESTROY', 'group-stream', group)
  },
  'unique-event-listeners': async (client) => {
    const listener = () => {}
    client.on('message', listener)
    await client.ping()
    client.off('message', listener)
  },
  info: (client) => client.info(),
}
let counter = 0

for (const [operation, run] of Object.entries(operations)) {
  let client: any
  scenarios[`shared-${operation}`] = { setup: () => void (client = create()), run: () => run(client) }
}

for (const operation of ['commands', 'pipeline', 'multi', 'script-pipeline', 'command-error']) {
  let client: any
  scenarios[`shared-timeouts-${operation}`] = {
    setup: () => void (client = create({ commandTimeout: 60_000, socketTimeout: 60_000 })),
    run: () => operations[operation](client),
  }
  let auto: any
  scenarios[`shared-auto-pipelining-${operation}`] = {
    setup: () => void (auto = create({ enableAutoPipelining: true })),
    run: () => Promise.all([operations[operation](auto), auto.get('a'), auto.get('b')]),
  }
  let offline: any
  scenarios[`shared-reconnect-${operation}`] = {
    setup: () => void (offline = createProxied()),
    run: async () => {
      await cutAndReconnect(offline)
      await operations[operation](offline)
    },
  }
}

const sharedReconnect: Record<string, { options?: object; setup?: (client: any) => unknown; run: (client: any) => Promise<unknown> }> = {
  idle: { run: cutAndReconnect },
  'resend-in-flight': {
    run: async (client) => {
      proxy.setForwarding(false)
      const pending = Promise.all([client.get('a'), client.pipeline().get('a').get('b').exec()])
      await new Promise(setImmediate)
      proxy.setForwarding(true)
      await cutAndReconnect(client)
      await pending
    },
  },
  'abort-in-flight': {
    options: { autoResendUnfulfilledCommands: false },
    run: async (client) => {
      proxy.setForwarding(false)
      const pending = Promise.allSettled([client.get('a'), client.multi().get('a').exec()])
      await new Promise(setImmediate)
      proxy.setForwarding(true)
      await cutAndReconnect(client)
      await pending
    },
  },
  'max-retries': {
    options: { maxRetriesPerRequest: 1 },
    run: async (client) => {
      proxy.setAccepting(false)
      proxy.cut()
      await nextEvent(client, 'reconnecting')
      await expectError(() => client.get('a'))
      const ready = nextEvent(client, 'ready')
      proxy.setAccepting(true)
      await ready
    },
  },
  'no-offline-queue': {
    options: { enableOfflineQueue: false },
    run: async (client) => {
      if (client.status !== 'ready') await nextEvent(client, 'ready')
      const ready = nextEvent(client, 'ready')
      const closed = nextEvent(client, 'close')
      proxy.cut()
      await closed
      await expectError(() => client.get('a'))
      await ready
    },
  },
  subscriber: { setup: (client) => client.subscribe('a', 'b'), run: cutAndReconnect },
  'pattern-subscriber-resp2': { options: { protocol: 2 }, setup: (client) => client.psubscribe('a*'), run: cutAndReconnect },
  blocked: {
    run: async (client) => {
      const { pending } = await blocked(client, () => client.blpop('reconnect-list', 0))
      await cutAndReconnect(client)
      await shared.lpush('reconnect-list', 1)
      await pending
    },
  },
  'watch-stale': {
    run: async (client) => {
      await client.watch('a')
      await cutAndReconnect(client)
      await ignoreError(() => client.multi().get('a').exec())
    },
  },
  'command-timeout': {
    options: { commandTimeout: 5 },
    run: async (client) => {
      if (client.status !== 'ready') await nextEvent(client, 'ready')
      proxy.setForwarding(false)
      await expectError(() => client.get('a'))
      proxy.setForwarding(true)
      await cutAndReconnect(client)
    },
  },
  'socket-timeout': {
    options: { socketTimeout: 20, autoResendUnfulfilledCommands: false },
    run: async (client) => {
      if (client.status !== 'ready') await nextEvent(client, 'ready')
      const ready = nextEvent(client, 'ready')
      proxy.setForwarding(false)
      const pending = expectError(() => client.get('a'))
      await nextEvent(client, 'close')
      proxy.setForwarding(true)
      await ready
      await pending
    },
  },
  'reconnect-on-error': {
    options: { reconnectOnError: () => 1 },
    run: async (client) => {
      if (client.status !== 'ready') await nextEvent(client, 'ready')
      const ready = nextEvent(client, 'ready')
      await expectError(() => client.hget('scan:1', 'a'))
      await ready
    },
  },
}

for (const [name, { options, run, setup }] of Object.entries(sharedReconnect)) {
  let client: any
  scenarios[`reconnect-${name}`] = {
    setup: async () => {
      client = createProxied(options)
      await once(client, 'ready')
      await setup?.(client)
    },
    run: () => run(client),
  }
}

Object.assign(scenarios, {
  'client-connect-refused-disconnect': {
    run: async () => {
      const client = create({ port: closedPort, retryStrategy: () => 1 })
      await nextEvent(client, 'reconnecting')
      await disconnect(client)
    },
  },
  'client-connect-refused-no-retry': {
    run: async () => {
      const client = create({ port: closedPort, retryStrategy: null })
      const pending = expectError(() => client.get('a'))
      await nextEvent(client, 'end')
      await pending
    },
  },
  'client-connect-timeout': {
    run: async () => {
      const client = create({ port: proxy.port, connectTimeout: 1, retryStrategy: null, lazyConnect: true })
      await ignoreError(() => client.connect())
      await disconnect(client)
    },
  },
  'client-disconnect-while-connecting': {
    run: async () => {
      const client = create()
      const pending = expectError(() => client.get('a'))
      await disconnect(client)
      await pending
    },
  },
  'client-quit-while-offline': {
    run: async () => {
      const client = create()
      await quit(client)
    },
  },
  'client-lazy-never-connected': {
    run: async () => {
      const client = create({ lazyConnect: true })
      await disconnect(client)
    },
  },
  'client-connect-again-after-end': {
    run: async () => {
      const client = create({ lazyConnect: true })
      await client.connect()
      await disconnect(client)
      await client.connect()
      await disconnect(client)
    },
  },
  'client-wrong-password': {
    run: async () => {
      const client = create({ password: 'wrong', username: 'nobody', retryStrategy: null, lazyConnect: true })
      await ignoreError(() => client.connect())
      if (client.status !== 'end') await nextEvent(client, 'end')
    },
  },
  'client-tls-to-plain-server': {
    run: async () => {
      const client = createProxied({ tls: {}, retryStrategy: null, lazyConnect: true })
      const connecting = client.connect().catch(noop)
      const timer = setInterval(proxy.cut, 5)
      await nextEvent(client, 'end')
      clearInterval(timer)
      await connecting
    },
  },
  'client-async-dispose-duplicate': {
    run: async () => {
      const client = shared.duplicate()
      client.on('error', noop)
      await client.ping()
      await disconnect(client)
    },
  },
  'client-monitor': {
    run: async () => {
      const monitor = await shared.monitor()
      const event = nextEvent(monitor, 'monitor')
      await shared.ping()
      await event
      await disconnect(monitor)
    },
  },
  'client-monitor-error': {
    run: () => expectError(() => refused.monitor()),
    setup: () => void (refused = create({ port: closedPort, lazyConnect: true, retryStrategy: null })),
  },
  'client-blocked-disconnect': {
    run: async () => {
      const client = create()
      const { pending } = await blocked(client, () => client.blpop('nothing', 0))
      await disconnect(client)
      await expectError(() => pending)
    },
  },
  'client-blocked-unblocked-by-other': {
    run: async () => {
      const client = create()
      const id = await client.client('ID')
      const { pending } = await blocked(client, () => client.blpop('nothing', 0))
      await shared.client('UNBLOCK', id)
      await pending
      await quit(client)
    },
  },
  'client-scan-stream-disconnect': {
    run: async () => {
      const client = create()
      const stream = client.scanStream({ count: 1 })
      stream.on('error', noop)
      const closed = nextEvent(stream, 'close')
      await nextEvent(stream, 'data')
      await disconnect(client)
      stream.destroy()
      await closed
    },
  },
  'shared-script-defined-once': { run: () => shared.sharedScript('a', 'b') },
  'diagnostics-channel': {
    setup: () => {
      const channel = diagnosticsChannel.tracingChannel('ioredis:command')
      channel.subscribe({ start: noop, end: noop, asyncStart: noop, asyncEnd: noop, error: noop })
    },
    run: async () => {
      await shared.get('a')
      await expectError(() => shared.hget('scan:1', 'a'))
      await shared.multi().get('a').exec()
    },
  },
} satisfies Record<string, Scenario>)
let refused: any
