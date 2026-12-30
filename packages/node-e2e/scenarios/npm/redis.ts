import { expectError, ignoreError, longLivedSignal, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, redisPackages, startRedis } from './helpers/databaseServers.ts'

export const packages = { redis: '6.4.0', ...redisPackages }

let redis: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let admin: any
let counter = 0

const create = ({ socket, ...options }: any = {}) =>
  redis.createClient({ socket: { port, host: '127.0.0.1', ...socket }, ...options }).on('error', noop)

const connect = (options?: any) => create(options).connect()

const connectProxied = ({ socket, ...options }: any = {}) =>
  connect({ socket: { port: proxy.port, reconnectStrategy: () => 1, ...socket }, ...options })

const waitUntilBlocked = async (id: number) => {
  while (!/ flags=\S*b/.test(await admin.sendCommand(['CLIENT', 'LIST', 'ID', `${id}`]))) {}
}

const once = async <T>(iterable: AsyncIterable<T>) => {
  for await (const value of iterable) return value
  return undefined
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  redis = await importPackage('redis')
  port = await startRedis()
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  admin = await connect()
  const values = Array.from({ length: 100 }, (_, i) => i)
  await admin.mSet(values.map((i) => [`scan:${i}`, `${i}`]))
  await admin.hSet('scan-hash', Object.fromEntries(values.map((i) => [i, i])))
  await admin.sAdd('scan-set', values.map(String))
  await admin.zAdd(
    'scan-zset',
    values.map((i) => ({ score: i, value: `${i}` })),
  )
}

const script = () =>
  redis.defineScript({
    NUMBER_OF_KEYS: 1,
    SCRIPT: 'return ARGV[1]',
    parseCommand: (parser: any, key: string, value: string) => {
      parser.pushKey(key)
      parser.push(value)
    },
    transformReply: undefined,
  })

const connections: Record<string, { options?: () => object; after?: (client: any) => unknown }> = {
  plain: {},
  resp2: { options: () => ({ RESP: 2 }) },
  'client-side-cache': { options: () => ({ clientSideCache: { ttl: 0, maxEntries: 0 } }), after: (client) => client.get('scan:1') },
  'emit-invalidate': { options: () => ({ emitInvalidate: true }), after: (client) => client.get('scan:1') },
  'ping-interval': { options: () => ({ pingInterval: 60_000 }) },
  timeouts: { options: () => ({ socket: { socketTimeout: 60_000 }, commandOptions: { timeout: 60_000 } }) },
  'maintenance-disabled': { options: () => ({ maintNotifications: 'disabled' }) },
  'database-and-name': { options: () => ({ database: 2, name: 'name', keyPrefix: 'prefix:' }), after: (client) => client.get('a') },
  scripts: { options: () => ({ scripts: { echo: script() } }), after: (client) => client.echo('a', 'b') },
  subscriber: { after: (client) => client.subscribe(['a', 'b'], noop) },
  'pattern-subscriber': { after: (client) => client.pSubscribe('a*', noop) },
  watching: { after: (client) => client.watch('a') },
  monitor: { after: (client) => client.monitor(noop) },
}

const endings: Record<string, (client: any) => Promise<unknown>> = {
  close: (client) => client.close(),
  destroy: async (client) => client.destroy(),
  quit: (client) => client.quit(),
  'close-pending': async (client) => {
    const pending = client.get('a')
    await client.close()
    await pending
  },
  'destroy-pending': async (client) => {
    const pending = expectError(() => client.get('a'))
    client.destroy()
    await pending
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const [connection, { after, options }] of Object.entries(connections)) {
  for (const [ending, end] of Object.entries(endings)) {
    // Monitoring connections don't answer commands like other connections do.
    if (connection === 'monitor' && (ending === 'quit' || ending === 'close-pending')) continue
    scenarios[`client-${connection}-${ending}`] = {
      run: async () => {
        const client = await connect(options?.())
        await after?.(client)
        await end(client)
      },
    }
  }
}

const operations: Record<string, (client: any) => Promise<unknown>> = {
  commands: async (client) => {
    await client.set('a', 'b', { expiration: { type: 'EX', value: 10 } })
    await client.get('a')
    await client.hSet('hash', { a: 1, b: 2 })
    await client.hGetAll('hash')
  },
  'command-error': (client) => expectError(() => client.hGet('scan:1', 'a')),
  'unknown-command': (client) => expectError(() => client.sendCommand(['NOPE'])),
  'auto-pipeline': (client) => Promise.all([client.get('a'), client.get('b'), client.get('c')]),
  'type-mapping': (client) => client.withTypeMapping({ [redis.RESP_TYPES.BLOB_STRING]: Buffer }).get('scan:1'),
  'abort-signal-long-lived': (client) => client.withAbortSignal(longLivedSignal).get('a'),
  'abort-signal-long-lived-multi': (client) => client.withAbortSignal(longLivedSignal).multi().get('a').get('b').exec(),
  'abort-signal-long-lived-pipeline': (client) => client.withAbortSignal(longLivedSignal).multi().get('a').get('b').execAsPipeline(),
  'abort-signal-long-lived-error': (client) => expectError(() => client.withAbortSignal(longLivedSignal).hGet('scan:1', 'a')),
  'abort-signal-aborted': (client) => expectError(() => client.withAbortSignal(AbortSignal.abort()).get('a')),
  'abort-signal-abort-queued': async (client) => {
    const controller = new AbortController()
    const pending = expectError(() => client.withAbortSignal(controller.signal).get('a'))
    controller.abort()
    await pending
  },
  'command-timeout-not-reached': (client) => client.withCommandOptions({ timeout: 60_000 }).get('a'),
  multi: (client) => client.multi().set('a', '1').get('a').exec(),
  'multi-pipeline': (client) => client.multi().set('a', '1').get('a').execAsPipeline(),
  'multi-discarded': async (client) => void client.multi().set('a', '1').get('a'),
  'multi-exec-abort': (client) => expectError(() => client.multi().addCommand(['NOPE']).get('a').exec()),
  'multi-command-error': (client) => expectError(() => client.multi().hGet('scan:1', 'a').get('a').exec()),
  'watch-changed': async (client) => {
    await client.watch('watched')
    await admin.incr('watched')
    await expectError(() => client.multi().get('a').exec())
  },
  'watch-unwatch': async (client) => {
    await client.watch('watched')
    await client.unwatch()
  },
  'subscribe-unsubscribe': async (client) => {
    await new Promise<void>((resolve) => {
      void client.subscribe('news', () => resolve()).then(() => admin.publish('news', 'x'))
    })
    await client.unsubscribe('news')
  },
  'subscribe-unique-listener': async (client) => {
    const channel = `news-${counter++}`
    const first = () => {}
    const second = () => {}
    await client.subscribe(channel, first)
    await client.subscribe(channel, second, true)
    await client.unsubscribe(channel, first)
    await client.unsubscribe(channel, second, true)
  },
  'subscribe-shared-channel-listener': async (client) => {
    const listener = () => {}
    await client.subscribe('shared', noop)
    await client.subscribe('shared', listener)
    await client.unsubscribe('shared', listener)
  },
  'psubscribe-punsubscribe': async (client) => {
    await client.pSubscribe(`pattern-${counter++}*`, noop)
    await client.pUnsubscribe()
  },
  'ssubscribe-sunsubscribe': async (client) => {
    const channel = `shard-${counter++}`
    await client.sSubscribe(channel, noop)
    await client.sUnsubscribe(channel)
  },
  'unsubscribe-never-subscribed': (client) => client.unsubscribe('missing'),
  'scan-iterator': async (client) => {
    for await (const keys of client.scanIterator({ MATCH: 'scan:*', COUNT: 10 })) keys.length
  },
  'scan-iterator-break': (client) => once(client.scanIterator({ COUNT: 10 })),
  'scan-iterators-of-types': async (client) => {
    for await (const entries of client.hScanIterator('scan-hash', { COUNT: 10 })) entries.length
    for await (const members of client.sScanIterator('scan-set', { COUNT: 10 })) members.length
    await once(client.zScanIterator('scan-zset', { COUNT: 10 }))
  },
  'scan-iterator-error': (client) => expectError(() => once(client.hScanIterator('scan:1'))),
  'blocking-timeout': (client) => client.blPop('missing', 0.01),
  'stream-read': async (client) => {
    await client.xAdd('stream', '*', { a: 'b' }, { TRIM: { strategy: 'MAXLEN', threshold: 10 } })
    await client.xRead({ key: 'stream', id: '0' }, { COUNT: 1, BLOCK: 10 })
  },
  'select-database': async (client) => {
    await client.select(3)
    await client.select(0)
  },
  'legacy-mode': (client) => new Promise((resolve) => client.legacy().get('a', resolve)),
  'eval-script': (client) => client.eval('return ARGV[1]', { arguments: ['a'] }),
  'function-error': (client) => expectError(() => client.fCall('missing', { keys: [], arguments: [] })),
  'client-tracking': async (client) => {
    await client.sendCommand(['CLIENT', 'TRACKING', 'ON'])
    await client.get('tracked')
    await admin.set('tracked', '1')
    await client.sendCommand(['CLIENT', 'TRACKING', 'OFF'])
  },
  'invalid-argument': (client) => expectError(() => client.set('a', undefined)),
}

for (const [operation, run] of Object.entries(operations)) {
  let client: any
  scenarios[`shared-${operation}`] = { setup: async () => void (client = await connect()), run: () => run(client) }
}
for (const operation of ['commands', 'command-error', 'multi', 'multi-pipeline', 'subscribe-unique-listener', 'abort-signal-long-lived']) {
  for (const [name, options] of Object.entries({ resp2: { RESP: 2 }, timeout: { commandOptions: { timeout: 60_000 } } })) {
    let client: any
    scenarios[`shared-${name}-${operation}`] = {
      setup: async () => void (client = await connect(options)),
      run: () => operations[operation](client),
    }
  }
}

const cutAndReconnect = async (client: any) => {
  const ready = nextEvent(client, 'ready')
  proxy.cut()
  await ready
}

const reconnects: Record<string, { options?: any; setup?: (client: any) => unknown; run: (client: any) => Promise<unknown> }> = {
  idle: { run: cutAndReconnect },
  'command-in-flight': {
    run: async (client) => {
      proxy.setForwarding(false)
      const pending = expectError(() => client.get('a'))
      await new Promise((resolve) => setTimeout(resolve, 5))
      proxy.setForwarding(true)
      await cutAndReconnect(client)
      await pending
    },
  },
  'offline-queue': {
    run: async (client) => {
      const ready = nextEvent(client, 'ready')
      const lost = nextEvent(client, 'reconnecting')
      proxy.cut()
      await lost
      await client.withAbortSignal(longLivedSignal).get('a')
      await ready
    },
  },
  'offline-queue-disabled': {
    options: { disableOfflineQueue: true },
    run: async (client) => {
      const ready = nextEvent(client, 'ready')
      const lost = nextEvent(client, 'reconnecting')
      proxy.cut()
      await lost
      await expectError(() => client.get('a'))
      await ready
    },
  },
  'server-unavailable': {
    run: async (client) => {
      proxy.setAccepting(false)
      proxy.cut()
      for (let i = 0; i < 3; i++) await nextEvent(client, 'reconnecting')
      const ready = nextEvent(client, 'ready')
      proxy.setAccepting(true)
      await ready
    },
  },
  subscriber: { setup: (client) => client.subscribe(['a', 'b'], noop), run: cutAndReconnect },
  'pattern-subscriber-resp2': { options: { RESP: 2 }, setup: (client) => client.pSubscribe('a*', noop), run: cutAndReconnect },
  watching: {
    run: async (client) => {
      await client.watch('a')
      await cutAndReconnect(client)
      await expectError(() => client.multi().get('a').exec())
    },
  },
  'client-side-cache': {
    options: { clientSideCache: { ttl: 0, maxEntries: 0 } },
    run: async (client) => {
      await client.get('scan:1')
      await cutAndReconnect(client)
      await client.get('scan:1')
    },
  },
  'ping-interval': { options: { pingInterval: 60_000 }, run: cutAndReconnect },
  monitor: { setup: (client) => client.monitor(noop), run: cutAndReconnect },
  'command-timeout': {
    run: async (client) => {
      proxy.setForwarding(false)
      await expectError(() => client.withCommandOptions({ timeout: 5, rejectInFlight: true }).get('a'))
      proxy.setForwarding(true)
      await cutAndReconnect(client)
    },
  },
  'socket-timeout': {
    options: { socket: { socketTimeout: 20 } },
    run: async (client) => {
      const ready = nextEvent(client, 'ready')
      await nextEvent(client, 'reconnecting')
      await ready
    },
  },
  'server-kills-client': {
    run: async (client) => {
      const id = await client.clientId()
      const ready = nextEvent(client, 'ready')
      await admin.sendCommand(['CLIENT', 'KILL', 'ID', `${id}`])
      await ready
    },
  },
}
for (const [name, { options, run, setup }] of Object.entries(reconnects)) {
  let client: any
  scenarios[`reconnect-${name}`] = {
    setup: async () => {
      client = await connectProxied(options)
      await setup?.(client)
    },
    run: () => run(client),
  }
}

const cacheOperations: Record<string, (client: any) => Promise<unknown>> = {
  'hit-and-invalidate': async (client) => {
    await client.get('cached')
    await client.get('cached')
    await admin.set('cached', `${counter++}`)
    while (client.clientSideCache?.size()) await client.ping()
  },
  'concurrent-miss': (client) => Promise.all([client.get('scan:2'), client.get('scan:2')]).then(() => client.clientSideCache?.clear()),
  'fetch-error': (client) => expectError(() => client.hGet('scan:1', 'a')),
  'unique-keys-limited': async (client) => {
    for (let i = 0; i < 20; i++) await client.get(`unique:${counter++}`)
  },
}
for (const [operation, run] of Object.entries(cacheOperations)) {
  let client: any
  scenarios[`cache-${operation}`] = {
    setup: async () => void (client = await connect({ clientSideCache: { ttl: 0, maxEntries: 10 } })),
    run: () => run(client),
  }
}
let sharedCache: any
let sharedPooledCache: any
scenarios['cache-shared-by-pools'] = {
  setup: () => void (sharedPooledCache = new redis.BasicPooledClientSideCache({ ttl: 0, maxEntries: 10 })),
  run: async () => {
    const pool = redis.createClientPool({ socket: { port, host: '127.0.0.1' }, RESP: 3 }, { clientSideCache: sharedPooledCache })
    pool.on('error', noop)
    await pool.connect()
    await pool.get('scan:1')
    await pool.close()
  },
}
scenarios['cache-shared-by-clients'] = {
  setup: () => void (sharedCache = new redis.BasicClientSideCache({ ttl: 0, maxEntries: 10 })),
  run: async () => {
    const client = await connect({ clientSideCache: sharedCache })
    await client.get('scan:1')
    await client.close()
  },
}

const others: Record<string, () => Promise<unknown>> = {
  'never-connected': async () => void create(),
  'never-connected-destroy': async () => create().destroy(),
  'connect-refused-no-retry': () => expectError(() => create({ socket: { port: closedPort, reconnectStrategy: false } }).connect()),
  'connect-refused-destroy': async () => {
    const client = create({ socket: { port: closedPort, reconnectStrategy: () => 1 } })
    const pending = ignoreError(() => client.connect())
    await nextEvent(client, 'reconnecting')
    client.destroy()
    await pending
  },
  'connect-refused-strategy-error': () =>
    expectError(() => create({ socket: { port: closedPort, reconnectStrategy: () => new Error('stop') } }).connect()),
  'connect-hanging-server': async () => {
    proxy.setForwarding(false)
    const client = create({ socket: { port: proxy.port, reconnectStrategy: false } })
    const pending = ignoreError(() => client.connect())
    await nextEvent(client, 'connect')
    client.destroy()
    await pending
    proxy.setForwarding(true)
  },
  'connect-destroy-immediately': async () => {
    const client = create()
    const pending = ignoreError(() => client.connect())
    client.destroy()
    await pending
  },
  'connect-wrong-password': () =>
    expectError(() => create({ username: 'nobody', password: 'wrong', socket: { reconnectStrategy: false } }).connect()),
  'connect-tls-to-plain-server': async () => {
    const timer = setInterval(proxy.cut, 5)
    await expectError(() => create({ socket: { port: proxy.port, tls: true, reconnectStrategy: false } }).connect())
    clearInterval(timer)
  },
  'close-and-connect-again': async () => {
    const client = await connect()
    await client.close()
    await client.connect()
    await client.close()
  },
  'terminated-by-strategy': async () => {
    const client = await connectProxied({ socket: { reconnectStrategy: false } })
    const terminated = nextEvent(client, 'terminated')
    proxy.cut()
    await terminated
  },
  'async-dispose-duplicate': async () => {
    const client = await admin.duplicate().on('error', noop).connect()
    await client.close()
  },
  'blocked-destroy': async () => {
    const client = await connect()
    const id = await client.clientId()
    const pending = expectError(() => client.blPop('nothing', 0))
    await waitUntilBlocked(id)
    client.destroy()
    await pending
  },
  'blocked-duplicate-unblocked': async () => {
    const client = await admin.duplicate().on('error', noop).connect()
    const id = await client.clientId()
    const pending = client.blPop('nothing', 0)
    await waitUntilBlocked(id)
    await admin.sendCommand(['CLIENT', 'UNBLOCK', `${id}`])
    await pending
    await client.close()
  },
  'destroy-during-scan-iterator': async () => {
    const client = await connect()
    const iterator = client.scanIterator({ COUNT: 1 })
    await iterator.next()
    client.destroy()
    await expectError(() => iterator.next())
  },
  'credentials-provider': async () => {
    const client = await connect({
      credentialsProvider: {
        type: 'streaming-credentials-provider',
        subscribe: async (listener: any) => {
          credentialListeners.add(listener)
          return [{ username: 'default', password: '' }, { dispose: () => credentialListeners.delete(listener) }]
        },
        onReAuthenticationError: noop,
      },
    })
    await client.close()
  },
}
const credentialListeners = new Set()
for (const [name, run] of Object.entries(others)) scenarios[`client-${name}`] = { run }

const createPool = (options: object = {}, clientOptions: any = {}) => {
  const socket = { port, host: '127.0.0.1', ...clientOptions.socket }
  return redis.createClientPool({ ...clientOptions, socket }, { minimum: 1, maximum: 3, ...options }).on('error', noop)
}

const poolOperations: Record<string, (pool: any) => Promise<unknown>> = {
  commands: operations.commands,
  concurrent: (pool) => Promise.all(Array.from({ length: 10 }, () => pool.get('a'))),
  multi: operations.multi,
  'command-error': operations['command-error'],
  execute: (pool) => pool.execute((client: any) => client.get('a')),
  'execute-error': (pool) => expectError(() => pool.execute(() => Promise.reject(new Error('stop')))),
  'execute-dirty-client': (pool) => pool.execute((client: any) => client.watch('a')),
  'execute-unique-listener': (pool) =>
    pool.execute(async (client: any) => {
      const listener = () => {}
      client.on('ready', listener)
      client.off('ready', listener)
    }),
  'abort-signal-long-lived': operations['abort-signal-long-lived'],
}
for (const [operation, run] of Object.entries(poolOperations)) {
  if (operation === 'abort-signal-long-lived') continue
  let pool: any
  scenarios[`pool-shared-${operation}`] = { setup: async () => void (pool = await createPool().connect()), run: () => run(pool) }
  scenarios[`pool-cycle-${operation}`] = {
    run: async () => {
      const pool = await createPool().connect()
      await run(pool)
      await pool.close()
    },
  }
}
const poolOthers: Record<string, () => Promise<unknown>> = {
  destroy: async () => {
    const pool = await createPool().connect()
    await pool.get('a')
    pool.destroy()
  },
  'destroy-pending': async () => {
    const pool = await createPool().connect()
    const pending = ignoreError(() => pool.get('a'))
    pool.destroy()
    await pending
  },
  'never-connected': async () => void createPool(),
  'connect-refused': async () => {
    const pool = createPool({}, { socket: { port: closedPort, reconnectStrategy: false } })
    await expectError(() => pool.connect())
    pool.destroy()
  },
}
for (const [name, run] of Object.entries(poolOthers)) scenarios[`pool-cycle-${name}`] = { run }
let shrinkingPool: any
scenarios['pool-shared-shrink'] = {
  setup: async () => void (shrinkingPool = await createPool({ minimum: 1, maximum: 5, cleanupDelay: 1 }).connect()),
  run: async () => {
    await Promise.all(Array.from({ length: 10 }, () => shrinkingPool.get('a')))
    while (shrinkingPool.totalClients > 1) await new Promise((resolve) => setTimeout(resolve, 1))
  },
}
let limitedPool: any
scenarios['pool-shared-acquire-timeout'] = {
  setup: async () => void (limitedPool = await createPool({ maximum: 1, acquireTimeout: 5 }).connect()),
  run: async () => {
    let release = noop
    const pending = limitedPool.execute(() => new Promise<void>((resolve) => (release = resolve)))
    await expectError(() => limitedPool.get('a'))
    release()
    await pending
  },
}
