import { expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, redisPackages, startRedis, startRedisCluster, startRedisSentinel } from './helpers/databaseServers.ts'

export const packages = { redis: '6.4.0', ...redisPackages }

type Proxy = Awaited<ReturnType<typeof createProxy>>

const host = '127.0.0.1'

let redis: any
let ports: readonly [number, number]
let masterPort = 0
let sentinelPort = 0
let closedPort = 0
let nodeProxies: readonly Proxy[]
let masterProxy: Proxy
let sentinelProxy: Proxy
let nodeAddressMap: Record<string, { host: string; port: number }>
let shared: any
let sharedSentinel: any

const createCluster = ({ rootPorts = ports, defaults, ...options }: any = {}) =>
  redis
    .createCluster({
      rootNodes: rootPorts.map((port: number) => ({ socket: { host, port } })),
      defaults: { ...defaults, socket: { reconnectStrategy: () => 1, ...defaults?.socket } },
      ...options,
    })
    .on('error', noop)

const createProxiedCluster = (options: object = {}) =>
  createCluster({ rootPorts: nodeProxies.map((proxy) => proxy.port), nodeAddressMap, ...options })

const createSentinel = (options: object = {}) =>
  redis.createSentinel({ name: 'main', sentinelRootNodes: [{ host, port: sentinelPort }], ...options }).on('error', noop)

const createProxiedSentinel = (options: object = {}) =>
  createSentinel({
    sentinelRootNodes: [{ host, port: sentinelProxy.port }],
    nodeAddressMap: { [`${host}:${masterPort}`]: { host, port: masterProxy.port } },
    ...options,
  })

export const load = async (importPackage: (name: string) => Promise<any>) => {
  redis = await importPackage('redis')
  ports = await startRedisCluster()
  nodeProxies = [await createProxy(ports[0]), await createProxy(ports[1])]
  nodeAddressMap = Object.fromEntries(ports.map((port, i) => [`${host}:${port}`, { host, port: nodeProxies[i].port }]))
  masterPort = await startRedis()
  sentinelPort = await startRedisSentinel(masterPort)
  masterProxy = await createProxy(masterPort)
  sentinelProxy = await createProxy(sentinelPort)
  closedPort = await getFreePort()
  shared = createCluster()
  await shared.connect()
  sharedSentinel = createSentinel()
  await sharedSentinel.connect()
  for (const client of [shared, sharedSentinel]) await Promise.all(Array.from({ length: 100 }, (_, i) => client.set(`scan:${i}`, `${i}`)))
}

const receive = async (client: any, subscribe: string, unsubscribe: string, channel: string, publish: string) => {
  let listener = noop
  const received = new Promise<void>((resolve) => (listener = resolve))
  await client[subscribe](channel, listener)
  await client[publish]('channel', 'hello')
  await received
  await client[unsubscribe](channel, listener)
}

const operations: Record<string, (client: any) => unknown> = {
  commands: (client) => Promise.all([client.set('a', '1'), client.set('b', '2'), client.set('c', '3'), client.get('a')]),
  'failing-command': async (client) => {
    await client.set('text', 'x')
    await expectError(() => client.incr('text'))
  },
  multi: (client) => client.multi().set('{m}a', '1').get('{m}a').exec(),
  'multi-failing-command': (client) => expectError(() => client.multi().set('{m}a', 'x').incr('{m}a').exec()),
  'multi-as-pipeline': (client) => client.multi().set('{m}a', '1').get('{m}a').execAsPipeline(),
  subscribe: (client) => receive(client, 'subscribe', 'unsubscribe', 'channel', 'publish'),
  'pattern-subscribe': (client) => receive(client, 'pSubscribe', 'pUnsubscribe', 'chan*', 'publish'),
}

const clusterOperations: Record<string, (client: any) => unknown> = {
  ...operations,
  'sharded-subscribe': (client) => receive(client, 'sSubscribe', 'sUnsubscribe', 'channel', 'sPublish'),
  'cross-slot-command': (client) => expectError(() => client.sendCommand('a', false, ['RENAME', 'a', 'b'])),
  'node-clients': async (client) => {
    for (const master of client.masters) {
      const node = await client.nodeClient(master)
      for await (const _ of node.scanIterator({ MATCH: 'scan:*' })) break
    }
  },
}

const sentinelOperations: Record<string, (client: any) => unknown> = {
  ...operations,
  use: (client) => client.use((lease: any) => lease.set('a', '1')),
  'use-throws': (client) =>
    expectError(() =>
      client.use(async (lease: any) => {
        await lease.watch('a')
        throw new Error('expected')
      }),
    ),
  'acquire-release': async (client) => {
    const lease = await client.acquire()
    await lease.watch('a')
    await lease.multi().set('a', '1').exec()
    await lease.release()
  },
  'scan-iterator': async (client) => {
    for await (const _ of client.scanIterator({ MATCH: 'scan:*' })) {
    }
  },
  'scan-iterator-break': async (client) => {
    for await (const _ of client.scanIterator({ MATCH: 'scan:*' })) break
  },
}

const scenario = (run: () => Promise<unknown>): Scenario => ({ run })

export const scenarios: Record<string, Scenario> = {}

const endings: Record<string, (client: any) => unknown> = {
  close: (client) => client.close(),
  destroy: (client) => client.destroy(),
}

const clusterOptions: Record<string, () => object> = {
  default: () => ({}),
  resp2: () => ({ RESP: 2 }),
  'client-side-cache': () => ({ clientSideCache: { ttl: 0, maxEntries: 0 } }),
  'minimize-connections': () => ({ minimizeConnections: true }),
  'use-replicas': () => ({ useReplicas: true }),
  'single-root-node': () => ({ rootPorts: [ports[0]] }),
  'key-prefix': () => ({ keyPrefix: 'app:' }),
}

const sentinelOptions: Record<string, () => object> = {
  default: () => ({}),
  resp2: () => ({ RESP: 2 }),
  'client-side-cache': () => ({ clientSideCache: { ttl: 0, maxEntries: 0 } }),
  'pool-of-3': () => ({ masterPoolSize: 3 }),
  'replica-pool': () => ({ replicaPoolSize: 1 }),
  'reserve-client': () => ({ reserveClient: true, masterPoolSize: 2 }),
  'scan-interval': () => ({ scanInterval: 5 }),
}

for (const [ending, end] of Object.entries(endings)) {
  for (const [name, options] of Object.entries(clusterOptions)) {
    scenarios[`cluster-${name}-${ending}`] = scenario(async () => {
      const cluster = await createCluster(options()).connect()
      await cluster.set('a', '1')
      await cluster.get('a')
      await end(cluster)
    })
  }
  for (const [name, options] of Object.entries(sentinelOptions)) {
    scenarios[`sentinel-${name}-${ending}`] = scenario(async () => {
      const client = await createSentinel(options()).connect()
      await client.set('a', '1')
      if (name !== 'replica-pool') await client.get('a')
      await end(client)
    })
  }
  scenarios[`cluster-subscribed-${ending}`] = scenario(async () => {
    const cluster = await createCluster().connect()
    await cluster.subscribe('channel', noop)
    await cluster.pSubscribe('chan*', noop)
    await cluster.sSubscribe('channel', noop)
    await end(cluster)
  })
  scenarios[`sentinel-subscribed-${ending}`] = scenario(async () => {
    const client = await createSentinel().connect()
    await client.subscribe('channel', noop)
    await client.pSubscribe('chan*', noop)
    await end(client)
  })
  scenarios[`cluster-commands-in-flight-${ending}`] = scenario(async () => {
    const cluster = await createCluster().connect()
    const pending = Promise.allSettled([cluster.set('a', '1'), cluster.set('b', '1'), cluster.set('c', '1')])
    await end(cluster)
    await pending
  })
  scenarios[`cluster-connection-lost-${ending}`] = scenario(async () => {
    const cluster = await createProxiedCluster().connect()
    await cluster.set('a', '1')
    for (const proxy of nodeProxies) proxy.cut()
    await ignoreError(() => cluster.set('a', '1'))
    await ignoreError(() => cluster.set('b', '1'))
    await end(cluster)
  })
  scenarios[`sentinel-connection-lost-${ending}`] = scenario(async () => {
    const client = await createProxiedSentinel().connect()
    await client.set('a', '1')
    masterProxy.cut()
    await ignoreError(() => client.set('a', '1'))
    await end(client)
  })
}

for (const [name, operation] of Object.entries(clusterOperations)) {
  scenarios[`cluster-${name}`] = scenario(async () => {
    const cluster = await createCluster().connect()
    await operation(cluster)
    await cluster.close()
  })
  scenarios[`cluster-shared-${name}`] = scenario(async () => {
    await operation(shared)
  })
}

for (const [name, operation] of Object.entries(sentinelOperations)) {
  scenarios[`sentinel-${name}`] = scenario(async () => {
    const client = await createSentinel().connect()
    await operation(client)
    await client.close()
  })
  scenarios[`sentinel-shared-${name}`] = scenario(async () => {
    await operation(sharedSentinel)
  })
}

Object.assign(scenarios, {
  'cluster-duplicate': scenario(async () => {
    const cluster = shared.duplicate().on('error', noop)
    await cluster.connect()
    await cluster.set('a', '1')
    await cluster.close()
  }),
  'cluster-never-connected': scenario(async () => {
    createCluster()
  }),
  'cluster-connect-failed': scenario(async () => {
    const cluster = createCluster({ rootPorts: [closedPort], defaults: { socket: { reconnectStrategy: false } } })
    await expectError(() => cluster.connect())
  }),
  'cluster-not-a-cluster-node': scenario(async () => {
    const cluster = createCluster({ rootPorts: [masterPort] })
    await expectError(() => cluster.connect())
  }),
  'cluster-one-root-node-down': scenario(async () => {
    const cluster = createCluster({ rootPorts: [closedPort, ports[0]], defaults: { socket: { reconnectStrategy: false } } })
    await cluster.connect()
    await cluster.set('a', '1')
    await cluster.close()
  }),
  'cluster-destroy-while-connecting': scenario(async () => {
    const cluster = createCluster()
    const connecting = ignoreError(() => cluster.connect())
    await ignoreError(() => cluster.destroy())
    await connecting
    await ignoreError(() => cluster.destroy())
  }),
  'cluster-node-client-duplicate': scenario(async () => {
    const node = await shared.nodeClient(shared.masters[0])
    const client = node.duplicate().on('error', noop)
    await client.connect()
    await client.ping()
    await client.close()
  }),
  'sentinel-duplicate': scenario(async () => {
    const client = sharedSentinel.duplicate().on('error', noop)
    await client.connect()
    await client.set('a', '1')
    await client.close()
  }),
  'sentinel-never-connected': scenario(async () => {
    createSentinel()
  }),
  'sentinel-connect-failed': scenario(async () => {
    const client = createSentinel({ sentinelRootNodes: [{ host, port: closedPort }], maxCommandRediscovers: 0 })
    await expectError(() => client.connect())
  }),
  'sentinel-unknown-master': scenario(async () => {
    const client = createSentinel({ name: 'unknown', maxCommandRediscovers: 0 })
    await expectError(() => client.connect())
  }),
  'sentinel-one-unreachable': scenario(async () => {
    const client = createSentinel({
      sentinelRootNodes: [
        { host, port: closedPort },
        { host, port: sentinelPort },
      ],
    })
    await client.connect()
    await client.set('a', '1')
    await client.close()
  }),
  'sentinel-sentinel-connection-lost': scenario(async () => {
    const client = await createProxiedSentinel().connect()
    await client.set('a', '1')
    const reconnecting = Promise.race([
      nextEvent(client, 'reconnecting'),
      nextEvent(client, 'client-error'),
      nextEvent(client, 'topology-change'),
    ])
    sentinelProxy.cut()
    await reconnecting
    await client.set('a', '1')
    await client.close()
  }),
  'sentinel-pool-exhausted': scenario(async () => {
    const client = await createSentinel({ masterPoolSize: 1 }).connect()
    const lease = await client.acquire()
    const waiting = client.set('a', '1')
    await lease.set('b', '1')
    await lease.release()
    await waiting
    await client.close()
  }),
})
