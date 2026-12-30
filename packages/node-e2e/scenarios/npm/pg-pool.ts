import { callback, expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, postgresOptions, postgresPackages, startPostgres } from './helpers/databaseServers.ts'

export const packages = { pg: '8.23.1', 'pg-pool': '3.14.0', ...postgresPackages }

let pg: any
let Pool: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let admin: any

const createPool = (options: object = {}) => {
  const pool = new Pool({ ...postgresOptions, port, ...options }, pg.Client)
  pool.on('error', noop)
  return pool
}

const terminate = (client: any) => admin.query('SELECT pg_terminate_backend($1)', [client.processID])

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: pg } = await importPackage('pg'))
  ;({ default: Pool } = await importPackage('pg-pool'))
  port = await startPostgres(importPackage)
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  admin = new pg.Client({ ...postgresOptions, port })
  await admin.connect()
}

const options: Record<string, object> = {
  default: {},
  'max-1': { max: 1 },
  'max-uses': { maxUses: 1 },
  'idle-timeout': { idleTimeoutMillis: 5 },
  'max-lifetime': { maxLifetimeSeconds: 3600 },
  'max-lifetime-expired': { maxLifetimeSeconds: 0.005 },
  'connection-timeout': { connectionTimeoutMillis: 60_000 },
  'exit-on-idle': { allowExitOnIdle: true, min: 1 },
  verify: { verify: (client: any, done: (error?: Error) => void) => client.query('SELECT 1', done) },
  'on-connect': { onConnect: (client: any) => client.query('SET search_path TO public') },
}

const operations: Record<string, (pool: any) => Promise<unknown>> = {
  query: (pool) => pool.query('SELECT $1::int', [1]),
  'query-callback': (pool) => callback((done) => pool.query('SELECT 1', done)),
  'query-error': (pool) => expectError(() => pool.query('SELECT nope')),
  'connect-release': async (pool) => {
    const client = await pool.connect()
    await client.query('SELECT 1')
    client.release()
  },
  'connect-release-error': async (pool) => {
    const client = await pool.connect()
    const removed = nextEvent(pool, 'remove')
    client.release(new Error('stop'))
    await removed
  },
  'connect-release-destroy': async (pool) => {
    const client = await pool.connect()
    const removed = nextEvent(pool, 'remove')
    client.release(true)
    await removed
  },
  'connect-callback': (pool) =>
    new Promise<void>((resolve, reject) => {
      pool.connect((error: any, _client: any, release: any) => {
        if (error) return reject(error)
        release()
        resolve()
      })
    }),
  'release-twice': async (pool) => {
    const client = await pool.connect()
    client.release()
    await expectError(async () => client.release())
  },
  transaction: async (pool) => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT 1')
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
  },
  'waiting-queue': (pool) => Promise.all(Array.from({ length: 12 }, () => pool.query('SELECT 1'))),
  'idle-client-terminated': async (pool) => {
    const client = await pool.connect()
    client.release()
    const removed = nextEvent(pool, 'remove')
    await terminate(client)
    await removed
  },
  'checked-out-client-terminated': async (pool) => {
    const client = await pool.connect()
    client.on('error', noop)
    const ended = nextEvent(client, 'end')
    await terminate(client)
    await ended
    client.release()
  },
  'client-terminated-during-query': async (pool) => {
    const client = await pool.connect()
    client.on('error', noop)
    const pending = expectError(() => client.query('SELECT pg_sleep(60)'))
    await terminate(client)
    await pending
    client.release()
  },
  'query-timeout': (pool) => expectError(() => pool.query({ text: 'SELECT pg_sleep(0.05)', query_timeout: 5 })),
  'query-terminates-itself': (pool) => expectError(() => pool.query('SELECT pg_terminate_backend(pg_backend_pid())')),
  'connect-client-listeners': async (pool) => {
    const client = await pool.connect()
    const listener = () => {}
    client.on('notice', listener)
    await client.query("DO $$ BEGIN RAISE NOTICE 'hi'; END $$")
    client.off('notice', listener)
    client.release()
  },
}

export const scenarios: Record<string, Scenario> = {}

// max-lifetime-expired clients may end during any wait, which a checked out client reports as removal.
const expiring = new Set(['idle-client-terminated', 'connect-release-error', 'connect-release-destroy'])
const removing = new Set(['idle-timeout', 'max-uses', 'max-lifetime-expired'])

for (const [option, value] of Object.entries(options)) {
  for (const [operation, run] of Object.entries(operations)) {
    if (removing.has(option) && expiring.has(operation)) continue
    let shared: any
    scenarios[`shared-${option}-${operation}`] = {
      setup: () => void (shared = createPool(value)),
      run: () => run(shared),
    }
    if (option !== 'default' && operation !== 'query') continue
    scenarios[`cycle-${option}-${operation}`] = {
      run: async () => {
        const pool = createPool(value)
        await run(pool)
        await pool.end()
      },
    }
  }
}

const others: Record<string, () => Promise<unknown>> = {
  'end-unused': () => createPool().end(),
  'end-callback': async () => {
    const pool = createPool()
    await pool.query('SELECT 1')
    await callback((done) => pool.end(done))
  },
  'end-twice': async () => {
    const pool = createPool()
    await pool.end()
    await expectError(() => pool.end())
  },
  'end-while-checked-out': async () => {
    const pool = createPool()
    const client = await pool.connect()
    const ended = pool.end()
    client.release()
    await ended
  },
  'end-while-connecting': async () => {
    const pool = createPool()
    const pending = ignoreError(() => pool.query('SELECT 1'))
    await pool.end()
    await pending
  },
  'connect-after-end': async () => {
    const pool = createPool()
    await pool.end()
    await expectError(() => pool.connect())
  },
  'connection-refused': async () => {
    const pool = createPool({ port: closedPort })
    await expectError(() => pool.query('SELECT 1'))
    await pool.end()
  },
  'on-connect-error': async () => {
    const pool = createPool({ onConnect: () => Promise.reject(new Error('stop')) })
    await expectError(() => pool.connect())
    await pool.end()
  },
  'verify-error': async () => {
    const pool = createPool({ verify: (_: any, done: any) => done(new Error('stop')) })
    await expectError(() => pool.connect())
    await pool.end()
  },
}
for (const [name, run] of Object.entries(others)) scenarios[`cycle-${name}`] = { run }

const failures: Record<string, { options: () => object; run: (pool: any) => Promise<unknown> }> = {
  'connection-refused': { options: () => ({ port: closedPort }), run: (pool) => expectError(() => pool.query('SELECT 1')) },
  'connection-timeout': {
    options: () => ({ port: proxy.port, connectionTimeoutMillis: 5 }),
    run: async (pool) => {
      proxy.setForwarding(false)
      await expectError(() => pool.connect())
      proxy.setForwarding(true)
    },
  },
  'waiting-timeout': {
    options: () => ({ max: 1, connectionTimeoutMillis: 60 }),
    run: async (pool) => {
      const client = await pool.connect()
      await expectError(() => pool.connect())
      client.release()
    },
  },
  'connection-lost-idle': {
    options: () => ({ port: proxy.port }),
    run: async (pool) => {
      await pool.query('SELECT 1')
      const removed = nextEvent(pool, 'remove')
      proxy.cut()
      await removed
    },
  },
  'connection-lost-during-query': {
    options: () => ({ port: proxy.port }),
    run: async (pool) => {
      const client = await pool.connect()
      client.on('error', noop)
      const pending = expectError(() => client.query('SELECT pg_sleep(60)'))
      proxy.cut()
      await pending
      client.release()
    },
  },
  'on-connect-error': {
    options: () => ({ onConnect: () => Promise.reject(new Error('stop')) }),
    run: (pool) => expectError(() => pool.connect()),
  },
  'verify-error': {
    options: () => ({ verify: (_: any, done: any) => done(new Error('stop')) }),
    run: (pool) => expectError(() => pool.connect()),
  },
}
for (const [name, { options, run }] of Object.entries(failures)) {
  let pool: any
  scenarios[`shared-failure-${name}`] = { setup: () => void (pool = createPool(options())), run: () => run(pool) }
}
