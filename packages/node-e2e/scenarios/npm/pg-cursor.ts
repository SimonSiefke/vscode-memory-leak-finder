import { callback, expectError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { postgresOptions, postgresPackages, startPostgres } from './helpers/databaseServers.ts'

export const packages = { pg: '8.23.1', 'pg-cursor': '2.22.1', ...postgresPackages }

let pg: any
let Cursor: any
let port = 0
let admin: any

const connect = async (options: object = {}) => {
  const client = new pg.Client({ ...postgresOptions, port, ...options })
  client.on('error', noop)
  await client.connect()
  return client
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: pg } = await importPackage('pg'))
  ;({ default: Cursor } = await importPackage('pg-cursor'))
  port = await startPostgres(importPackage)
  admin = await connect()
}

const open = (client: any, text = 'SELECT generate_series(1, 100) AS n', values?: unknown[], config?: object) =>
  client.query(new Cursor(text, values, config))

const operations: Record<string, (client: any) => Promise<unknown>> = {
  'read-all': async (client) => {
    const cursor = open(client)
    while ((await cursor.read(30)).length) {}
    await cursor.close()
  },
  'read-callback': async (client) => {
    const cursor = open(client)
    await callback((done) => cursor.read(1000, done))
    await callback((done) => cursor.close(done))
  },
  'close-early': async (client) => {
    const cursor = open(client)
    await cursor.read(10)
    await cursor.close()
  },
  'close-unread': (client) => open(client).close(),
  'close-twice': async (client) => {
    const cursor = open(client)
    await cursor.read(10)
    await cursor.close()
    await cursor.close()
  },
  'row-events': async (client) => {
    const cursor = open(client)
    cursor.on('row', noop)
    const ended = nextEvent(cursor, 'end')
    await cursor.read(1000)
    await ended
  },
  'row-mode-array': async (client) => {
    const cursor = open(client, 'SELECT generate_series(1, $1::int)', [100], { rowMode: 'array' })
    await cursor.read(1000)
    await cursor.close()
  },
  'syntax-error': async (client) => {
    const cursor = open(client, 'NOPE')
    await expectError(() => cursor.read(10))
    await cursor.close()
    await client.query('SELECT 1')
  },
  'error-while-reading': async (client) => {
    const cursor = open(client, 'SELECT 1 / (50 - n) FROM generate_series(1, 100) n')
    await cursor.read(10)
    await expectError(() => cursor.read(1000))
    await cursor.close()
    await client.query('SELECT 1')
  },
  'error-listener': async (client) => {
    const cursor = open(client, 'SELECT nope')
    const error = nextEvent(cursor, 'error')
    await expectError(() => cursor.read(10))
    await error
    await client.query('SELECT 1')
  },
  'no-data': async (client) => {
    const cursor = open(client, 'CREATE TEMP TABLE IF NOT EXISTS temporary (a int)')
    await cursor.read(10)
    await cursor.close()
  },
  'empty-result': async (client) => {
    const cursor = open(client, 'SELECT 1 WHERE false')
    await cursor.read(10)
    await cursor.close()
  },
  transaction: async (client) => {
    await client.query('BEGIN')
    const cursor = open(client)
    await cursor.read(10)
    await cursor.close()
    await client.query('ROLLBACK')
  },
  'query-timeout-not-reached': async (client) => {
    const cursor = new Cursor('SELECT generate_series(1, 100)')
    cursor.query_timeout = 60_000
    client.query(cursor)
    await cursor.read(1000)
    await cursor.close()
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const [operation, run] of Object.entries(operations)) {
  let shared: any
  scenarios[`shared-${operation}`] = { setup: async () => void (shared = await connect()), run: () => run(shared) }
  scenarios[`cycle-${operation}`] = {
    run: async () => {
      const client = await connect()
      await run(client)
      await client.end()
    },
  }
}
let timeoutClient: any
let pool: any
Object.assign(scenarios, {
  'shared-client-query-timeout-not-reached': {
    setup: async () => void (timeoutClient = await connect({ query_timeout: 60_000 })),
    run: () => operations['read-all'](timeoutClient),
  },
  'pool-read-release': {
    setup: () => void (pool = new pg.Pool({ ...postgresOptions, port }).on('error', noop)),
    run: async () => {
      const client = await pool.connect()
      await operations['close-early'](client)
      client.release()
    },
  },
  'cycle-end-with-open-cursor': {
    run: async () => {
      const client = await connect()
      const cursor = open(client)
      await cursor.read(10)
      await client.end()
    },
  },
  'cycle-connection-lost': {
    run: async () => {
      const client = await connect()
      const cursor = open(client)
      await cursor.read(10)
      const ended = nextEvent(client, 'end')
      await admin.query('SELECT pg_terminate_backend($1)', [client.processID])
      await ended
    },
  },
} satisfies Record<string, Scenario>)
