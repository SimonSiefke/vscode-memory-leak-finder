import { once } from 'node:events'
import { expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, redisPackages, startRedis, startRedisCluster, startRedisSentinel } from './helpers/databaseServers.ts'

export const packages = { ioredis: '6.2.0', ...redisPackages }

const host = '127.0.0.1'

let Redis: any
let ports: readonly [number, number]
let masterPort = 0
let sentinelPort = 0
let closedPort = 0
let shared: any
let sharedSentinel: any
let masterProxy: Awaited<ReturnType<typeof createProxy>>
let sentinelProxy: Awaited<ReturnType<typeof createProxy>>
let natMap: Record<string, { host: string; port: number }> = {}
let nodeProxies: readonly Awaited<ReturnType<typeof createProxy>>[]

const createCluster = (options: object = {}, startupPorts: readonly number[] = ports) =>
  new Redis.Cluster(
    startupPorts.map((port) => ({ host, port })),
    { clusterRetryStrategy: () => 1, ...options },
  ).on('error', noop)

const createProxiedCluster = (options: object = {}) =>
  createCluster(
    { natMap, ...options },
    nodeProxies.map((proxy) => proxy.port),
  )

const createSentinel = (options: object = {}) =>
  new Redis({
    sentinels: [{ host, port: sentinelPort }],
    name: 'main',
    sentinelRetryStrategy: () => 1,
    retryStrategy: () => 1,
    ...options,
  }).on('error', noop)

const createProxiedSentinel = (options: object = {}) =>
  createSentinel({
    sentinels: [{ host, port: sentinelProxy.port }],
    natMap: { [`${host}:${masterPort}`]: { host, port: masterProxy.port } },
    ...options,
  })

const ready = async (client: any) => {
  if (client.status !== 'ready') await nextEvent(client, 'ready')
}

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

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: Redis } = await importPackage('ioredis'))
  ports = await startRedisCluster()
  nodeProxies = [await createProxy(ports[0]), await createProxy(ports[1])]
  natMap = Object.fromEntries(ports.map((port, i) => [`${host}:${port}`, { host, port: nodeProxies[i].port }]))
  masterPort = await startRedis()
  sentinelPort = await startRedisSentinel(masterPort)
  masterProxy = await createProxy(masterPort)
  sentinelProxy = await createProxy(sentinelPort)
  closedPort = await getFreePort()
  shared = createCluster()
  await ready(shared)
  await Promise.all(Array.from({ length: 100 }, (_, i) => shared.set(`scan:${i}`, i)))
  sharedSentinel = createSentinel()
  await ready(sharedSentinel)
}

const operations: Record<string, (client: any) => unknown> = {
  commands: async (client) => {
    await Promise.all([client.set('a', 1), client.set('b', 2), client.set('c', 3), client.get('a')])
  },
  'failing-command': (client) => expectError(() => client.incr('scan:1', 'extra')),
  'cross-slot-command': (client) => expectError(() => client.mget('a', 'b')),
  pipeline: async (client) => {
    await client.pipeline().set('{p}a', 1).get('{p}a').exec()
  },
  'pipeline-failing-command': async (client) => {
    await client.pipeline().set('{p}a', 'x').incr('{p}a').get('{p}a').exec()
  },
  multi: async (client) => {
    await client.multi().set('{m}a', 1).get('{m}a').exec()
  },
  'multi-discarded': async (client) => {
    await expectError(() => client.multi().set('{m}a').set('{m}a', 1).exec())
  },
  'define-command': async (client) => {
    client.defineCommand('echoKey', { numberOfKeys: 1, lua: 'return KEYS[1]' })
    await client.echoKey('a')
  },
  subscribe: async (client) => {
    await client.subscribe('channel')
    const message = nextEvent(client, 'message')
    await client.publish('channel', 'hello')
    await message
    await client.unsubscribe('channel')
  },
  'pattern-subscribe': async (client) => {
    await client.psubscribe('chan*')
    const message = nextEvent(client, 'pmessage')
    await client.publish('channel', 'hello')
    await message
    await client.punsubscribe('chan*')
  },
}

const clusterOptions: Record<string, object> = {
  default: {},
  'lazy-connect': { lazyConnect: true },
  'auto-pipelining': { enableAutoPipelining: true },
  'scale-reads-slave': { scaleReads: 'slave' },
  'no-ready-check': { enableReadyCheck: false },
  'slots-refresh-interval': { slotsRefreshInterval: 5 },
  'single-startup-node': { redisOptions: { connectionName: 'app' } },
}

const scenario = (run: () => Promise<unknown>): Scenario => ({ run }) as Scenario

export const scenarios: Record<string, Scenario> = {}

for (const [name, options] of Object.entries(clusterOptions)) {
  for (const [ending, end] of Object.entries({ quit, disconnect })) {
    scenarios[`cluster-${name}-${ending}`] = scenario(async () => {
      const cluster = createCluster(options, name === 'single-startup-node' ? [ports[0]] : ports)
      await cluster.set('a', 1)
      await cluster.set('b', 1)
      await end(cluster)
    })
  }
}

for (const [name, operation] of Object.entries(operations)) {
  scenarios[`cluster-${name}`] = scenario(async () => {
    const cluster = createCluster()
    await operation(cluster)
    await quit(cluster)
  })
  scenarios[`cluster-shared-${name}`] = scenario(async () => {
    await operation(shared)
  })
  if (name === 'cross-slot-command' || name.includes('subscribe')) continue
  scenarios[`sentinel-${name}`] = scenario(async () => {
    const client = createSentinel()
    await operation(client)
    await quit(client)
  })
  scenarios[`sentinel-shared-${name}`] = scenario(async () => {
    await operation(sharedSentinel)
  })
}
Object.assign(scenarios, {
  'cluster-sharded-subscribe': scenario(async () => {
    const cluster = createCluster({ shardedSubscribers: true })
    await ready(cluster)
    await cluster.ssubscribe('channel')
    const message = nextEvent(cluster, 'smessage')
    await cluster.spublish('channel', 'hello')
    await message
    await cluster.sunsubscribe('channel')
    await quit(cluster)
  }),
  'cluster-sharded-subscribe-disconnect': scenario(async () => {
    const cluster = createCluster({ shardedSubscribers: true })
    await ready(cluster)
    await cluster.ssubscribe('channel')
    await disconnect(cluster)
  }),
  'cluster-subscribed-disconnect': scenario(async () => {
    const cluster = createCluster()
    await cluster.subscribe('channel')
    await cluster.psubscribe('chan*')
    await disconnect(cluster)
  }),
  'cluster-disconnect-while-connecting': scenario(async () => {
    const cluster = createCluster()
    await disconnect(cluster)
  }),
  'cluster-disconnect-with-commands-in-flight': scenario(async () => {
    const cluster = createCluster()
    await ready(cluster)
    const pending = Promise.allSettled([cluster.set('a', 1), cluster.set('b', 1), cluster.set('c', 1)])
    await disconnect(cluster)
    await pending
  }),
  'cluster-disconnect-with-offline-queue': scenario(async () => {
    const cluster = createCluster()
    const pending = Promise.allSettled([cluster.set('a', 1), cluster.set('b', 1)])
    await disconnect(cluster)
    await pending
  }),
  'cluster-connect-failed': scenario(async () => {
    const cluster = createCluster({ clusterRetryStrategy: null }, [closedPort])
    const pending = Promise.allSettled([cluster.set('a', 1)])
    await nextEvent(cluster, 'end')
    await pending
  }),
  'cluster-connect-failed-retries': scenario(async () => {
    const cluster = createCluster({ clusterRetryStrategy: (times: number) => (times < 4 ? 1 : null) }, [closedPort])
    await nextEvent(cluster, 'end')
  }),
  'cluster-lazy-connect-rejected': scenario(async () => {
    const cluster = createCluster({ lazyConnect: true, clusterRetryStrategy: null }, [closedPort])
    await expectError(() => cluster.connect())
    if (cluster.status !== 'end') await nextEvent(cluster, 'end')
  }),
  'cluster-one-startup-node-down': scenario(async () => {
    const cluster = createCluster({}, [closedPort, ports[0]])
    await cluster.set('a', 1)
    await disconnect(cluster)
  }),
  'cluster-not-a-cluster-node': scenario(async () => {
    const cluster = createCluster({ clusterRetryStrategy: null }, [masterPort])
    await nextEvent(cluster, 'end')
  }),
  'cluster-never-connected': scenario(async () => {
    createCluster({ lazyConnect: true })
  }),
  'cluster-never-connected-disconnect': scenario(async () => {
    const cluster = createCluster({ lazyConnect: true })
    cluster.disconnect()
  }),
  'cluster-duplicate': scenario(async () => {
    const cluster = shared.duplicate()
    cluster.on('error', noop)
    await cluster.set('a', 1)
    await disconnect(cluster)
  }),
  'cluster-connection-lost': scenario(async () => {
    const cluster = createProxiedCluster()
    await cluster.set('a', 1)
    for (const proxy of nodeProxies) proxy.cut()
    await cluster.set('a', 1)
    await cluster.set('b', 1)
    await disconnect(cluster)
  }),
  'cluster-connection-lost-with-commands-in-flight': scenario(async () => {
    const cluster = createProxiedCluster()
    await cluster.set('a', 1)
    const pending = Promise.allSettled([cluster.set('a', 1), cluster.set('b', 1), cluster.set('c', 1)])
    for (const proxy of nodeProxies) proxy.cut()
    await pending
    await disconnect(cluster)
  }),
  'cluster-subscribed-connection-lost': scenario(async () => {
    const cluster = createProxiedCluster()
    await cluster.subscribe('channel')
    for (const proxy of nodeProxies) proxy.cut()
    await cluster.set('a', 1)
    await disconnect(cluster)
  }),
  'cluster-shared-refresh-slots': scenario(async () => {
    await new Promise((resolve) => shared.refreshSlotsCache(resolve))
  }),
  'cluster-shared-node-commands': scenario(async () => {
    await Promise.all(shared.nodes('master').map((node: any) => node.dbsize()))
  }),
  'cluster-shared-moved-redirect': scenario(async () => {
    const [first, second] = shared.nodes('master')
    await ignoreError(() => first.get('scan:1'))
    await ignoreError(() => second.get('scan:1'))
    await shared.get('scan:1')
  }),
  'cluster-shared-scan-streams': scenario(async () => {
    for (const node of shared.nodes('master')) {
      const stream = node.scanStream({ match: 'scan:*', count: 10 })
      stream.resume()
      await once(stream, 'end')
    }
  }),
  'cluster-shared-scan-stream-destroyed': scenario(async () => {
    const stream = shared.nodes('master')[0].scanStream({ match: 'scan:*', count: 5 })
    await once(stream, 'data')
    stream.destroy()
    if (!stream.closed) await once(stream, 'close')
  }),
  'cluster-shared-hscan-stream': scenario(async () => {
    await shared.hset('hash', { a: 1, b: 2 })
    const stream = shared.hscanStream('hash')
    stream.resume()
    await once(stream, 'end')
  }),
  'cluster-shared-failing-pipeline-cross-slot': scenario(async () => {
    await expectError(() => shared.pipeline().set('a', 1).set('b', 1).set('c', 1).exec())
  }),
  'sentinel-disconnect': scenario(async () => {
    const client = createSentinel()
    await ready(client)
    await disconnect(client)
  }),
  'sentinel-failover-detector': scenario(async () => {
    const client = createSentinel({ failoverDetector: true })
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-failover-detector-quit': scenario(async () => {
    const client = createSentinel({ failoverDetector: true })
    await client.set('a', 1)
    await quit(client)
  }),
  'sentinel-failover-detector-connection-lost': scenario(async () => {
    const client = createProxiedSentinel({ failoverDetector: true })
    await client.set('a', 1)
    const reconnected = nextEvent(client, 'reconnecting')
    masterProxy.cut()
    await reconnected
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-disconnect-while-connecting': scenario(async () => {
    const client = createSentinel()
    await disconnect(client)
  }),
  'sentinel-connection-lost': scenario(async () => {
    const client = createProxiedSentinel()
    await client.set('a', 1)
    const reconnected = nextEvent(client, 'reconnecting')
    masterProxy.cut()
    await reconnected
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-sentinel-connection-lost': scenario(async () => {
    const client = createProxiedSentinel({ failoverDetector: true })
    await client.set('a', 1)
    sentinelProxy.cut()
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-unknown-master': scenario(async () => {
    const client = createSentinel({ name: 'unknown', sentinelRetryStrategy: null, retryStrategy: null })
    await nextEvent(client, 'end')
  }),
  'sentinel-unreachable': scenario(async () => {
    const client = createSentinel({ sentinels: [{ host, port: closedPort }], sentinelRetryStrategy: null, retryStrategy: null })
    await nextEvent(client, 'end')
  }),
  'sentinel-unreachable-retries': scenario(async () => {
    const client = createSentinel({
      sentinels: [{ host, port: closedPort }],
      sentinelRetryStrategy: (times: number) => (times < 4 ? 1 : null),
      retryStrategy: null,
    })
    await nextEvent(client, 'end')
  }),
  'sentinel-first-unreachable': scenario(async () => {
    const client = createSentinel({
      sentinels: [
        { host, port: closedPort },
        { host, port: sentinelPort },
      ],
    })
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-no-replica': scenario(async () => {
    const client = createSentinel({ role: 'slave', sentinelRetryStrategy: null, retryStrategy: null })
    await nextEvent(client, 'end')
  }),
  'sentinel-duplicate': scenario(async () => {
    const client = sharedSentinel.duplicate()
    client.on('error', noop)
    await client.set('a', 1)
    await disconnect(client)
  }),
  'sentinel-subscribe': scenario(async () => {
    const client = createSentinel()
    await client.subscribe('channel')
    const message = nextEvent(client, 'message')
    await sharedSentinel.publish('channel', 'hello')
    await message
    await client.unsubscribe('channel')
    await quit(client)
  }),
})
