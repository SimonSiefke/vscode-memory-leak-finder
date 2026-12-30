import { cert } from '../../src/certificate.ts'
import { callback, expectError, ignoreError, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, postgresOptions, postgresPackages, startPostgres } from './helpers/databaseServers.ts'

export const packages = { pg: '8.23.1', ...postgresPackages }

let pg: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let admin: any
let counter = 0

const createClient = (options: object = {}) => {
  const client = new pg.Client({ ...postgresOptions, port, ...options })
  client.on('error', noop)
  return client
}

const connect = async (options?: object) => {
  const client = createClient(options)
  await client.connect()
  return client
}

const terminate = (client: any) => admin.query('SELECT pg_terminate_backend($1)', [client.processID])

const waitUntilActive = async (client: any) => {
  while (true) {
    const { rows } = await admin.query('SELECT state FROM pg_stat_activity WHERE pid = $1', [client.processID])
    if (rows[0]?.state === 'active') return
  }
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: pg } = await importPackage('pg'))
  port = await startPostgres(importPackage)
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  admin = await connect()
  await admin.query('CREATE TABLE items (id serial PRIMARY KEY, name text UNIQUE)')
}

const connections: Record<string, { options?: () => object; after?: (client: any) => unknown }> = {
  plain: {},
  ssl: { options: () => ({ ssl: { ca: cert, checkServerIdentity: noop } }) },
  'ssl-direct': { options: () => ({ ssl: { ca: cert, checkServerIdentity: noop }, sslnegotiation: 'direct' }) },
  'keep-alive': { options: () => ({ keepAlive: true, keepAliveInitialDelayMillis: 1000 }) },
  timeouts: {
    options: () => ({ connectionTimeoutMillis: 60_000, query_timeout: 60_000, statement_timeout: 60_000, lock_timeout: 60_000 }),
    after: (client) => client.query('SELECT 1'),
  },
  pipeline: { options: () => ({ pipeline: true }), after: (client) => Promise.all([client.query('SELECT 1'), client.query('SELECT 2')]) },
  binary: { options: () => ({ binary: true }), after: (client) => client.query('SELECT $1::int', [1]) },
  prepared: { after: (client) => client.query({ name: 'one', text: 'SELECT $1::int', values: [1] }) },
  listening: { after: (client) => client.query('LISTEN news') },
  'in-transaction': { after: (client) => client.query('BEGIN') },
}

const endings: Record<string, (client: any) => Promise<unknown>> = {
  end: (client) => client.end(),
  'end-callback': (client) => callback((done) => client.end(done)),
  'end-with-active-query': async (client) => {
    const pending = expectError(() => client.query('SELECT pg_sleep(60)'))
    await waitUntilActive(client)
    await client.end()
    await pending
  },
  'server-terminates': async (client) => {
    const ended = nextEvent(client, 'end')
    await terminate(client)
    await ended
  },
  'server-terminates-active-query': async (client) => {
    const ended = nextEvent(client, 'end')
    const pending = expectError(() => client.query('SELECT pg_sleep(60)'))
    await waitUntilActive(client)
    await terminate(client)
    await Promise.all([pending, ended])
  },
  'socket-destroyed': async (client) => {
    const ended = nextEvent(client, 'end')
    client.connection.stream.destroy()
    await ended
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const [connection, { after, options }] of Object.entries(connections)) {
  for (const [ending, end] of Object.entries(endings)) {
    // Pipelined queries are completed before the connection ends.
    if (connection === 'pipeline' && ending === 'end-with-active-query') continue
    scenarios[`client-${connection}-${ending}`] = {
      run: async () => {
        const client = await connect(options?.())
        await after?.(client)
        await end(client)
      },
    }
  }
}

const failingConnections: Record<string, (() => Promise<unknown>) | Scenario> = {
  refused: () => expectError(() => createClient({ port: closedPort }).connect()),
  'refused-callback': () => new Promise((resolve) => createClient({ port: closedPort }).connect(resolve)),
  'unknown-database': () => expectError(() => createClient({ database: 'missing' }).connect()),
  timeout: async () => {
    const client = createClient({ port: proxy.port, connectionTimeoutMillis: 5 })
    proxy.setForwarding(false)
    await expectError(() => client.connect())
    proxy.setForwarding(true)
  },
  'untrusted-certificate': () => expectError(() => createClient({ ssl: true }).connect()),
  'lost-while-connecting': async () => {
    proxy.setForwarding(false)
    const client = createClient({ port: proxy.port })
    const pending = expectError(() => client.connect())
    client.connection.stream.once('connect', () => setImmediate(() => client.connection.stream.destroy()))
    await pending
    proxy.setForwarding(true)
  },
  'end-while-connecting': async () => {
    const client = createClient()
    const pending = ignoreError(() => client.connect())
    const closed = waitForClose(client.connection.stream)
    client.connection.stream.once('connect', () => void client.end())
    await closed
    void pending
  },
  'end-without-connect': () => createClient().end(),
  'connect-twice': async () => {
    const client = await connect()
    await expectError(() => client.connect())
    await client.end()
  },
}
for (const [name, run] of Object.entries(failingConnections)) scenarios[`connect-${name}`] = typeof run === 'function' ? { run } : run

const operations: Record<string, (client: any) => Promise<unknown>> = {
  simple: (client) => client.query('SELECT 1 AS a'),
  parameters: (client) => client.query('SELECT $1::text, $2::json, $3::timestamptz', ['a', { a: 1 }, new Date()]),
  callback: (client) => callback((done) => client.query('SELECT 1', done)),
  'query-object': async (client) => {
    const query = new pg.Query('SELECT generate_series(1, 10)')
    query.on('row', noop)
    const ended = nextEvent(query, 'end')
    client.query(query)
    await ended
  },
  'query-object-error': async (client) => {
    const query = new pg.Query('SELECT nope')
    const error = nextEvent(query, 'error')
    client.query(query)
    await error
  },
  'row-mode-array': (client) => client.query({ text: 'SELECT 1, 2', rowMode: 'array' }),
  'custom-types': (client) => client.query({ text: 'SELECT 1::int', types: { getTypeParser: () => (value: string) => value } }),
  prepared: (client) => client.query({ name: 'prepared', text: 'SELECT $1::int', values: [counter++] }),
  'prepared-execution-error': (client) => expectError(() => client.query({ name: 'failing', text: 'SELECT 1 / $1::int', values: [0] })),
  'prepared-parse-error-unique-names': (client) =>
    expectError(() => client.query({ name: `broken-${counter++}`, text: 'SELECT nope', values: [] })),
  'prepared-limited-rows': (client) => client.query({ text: 'SELECT generate_series(1, 30)', rows: 10 }),
  'syntax-error': (client) => expectError(() => client.query('NOPE')),
  'constraint-error': async (client) => {
    await client.query("INSERT INTO items (name) VALUES ('same') ON CONFLICT DO NOTHING")
    await expectError(() => client.query('INSERT INTO items (name) VALUES ($1)', ['same']))
  },
  'value-conversion-error': (client) =>
    expectError(() =>
      client.query('SELECT $1::text', [
        {
          toPostgres() {
            throw new Error('stop')
          },
        },
      ]),
    ),
  'multiple-statements': (client) => client.query('SELECT 1; SELECT 2; SELECT 3'),
  'empty-query': (client) => client.query(''),
  notice: async (client) => {
    const notice = nextEvent(client, 'notice')
    await client.query("DO $$ BEGIN RAISE NOTICE 'hi'; END $$")
    await notice
  },
  'listen-notify-unlisten': async (client) => {
    await client.query('LISTEN news')
    const notification = nextEvent(client, 'notification')
    await admin.query("NOTIFY news, 'x'")
    await notification
    await client.query('UNLISTEN news')
  },
  'transaction-commit': async (client) => {
    await client.query('BEGIN')
    await client.query('INSERT INTO items (name) VALUES (NULL)')
    await client.query('COMMIT')
  },
  'transaction-rollback': async (client) => {
    await client.query('BEGIN')
    await expectError(() => client.query('SELECT nope'))
    await expectError(() => client.query('SELECT 1'))
    await client.query('ROLLBACK')
  },
  'transaction-savepoint': async (client) => {
    await client.query('BEGIN')
    await client.query('SAVEPOINT a')
    await expectError(() => client.query('SELECT nope'))
    await client.query('ROLLBACK TO SAVEPOINT a')
    await client.query('COMMIT')
  },
  'query-timeout-not-reached': (client) => client.query({ text: 'SELECT 1', query_timeout: 60_000 }),
  'query-timeout-error': (client) => expectError(() => client.query({ text: 'SELECT nope', query_timeout: 60_000 })),
  'query-timeout-reached': async (client) => {
    await expectError(() => client.query({ text: 'SELECT pg_sleep(0.02)', query_timeout: 5 }))
    await client.query('SELECT 1')
  },
  'query-timeout-queued': async (client) => {
    const slow = client.query('SELECT pg_sleep(0.02)')
    await expectError(() => client.query({ text: 'SELECT 1', query_timeout: 5 }))
    await slow
  },
  'statement-timeout': async (client) => {
    await client.query('SET statement_timeout = 5')
    await expectError(() => client.query('SELECT pg_sleep(1)'))
    await client.query('SET statement_timeout = 0')
  },
  'cancelled-by-other': async (client) => {
    const pending = expectError(() => client.query('SELECT pg_sleep(60)'))
    await waitUntilActive(client)
    await admin.query('SELECT pg_cancel_backend($1)', [client.processID])
    await pending
  },
  'cancelled-with-cancel-client': async (client) => {
    const query = new pg.Query('SELECT pg_sleep(60)')
    const error = nextEvent(query, 'error')
    client.query(query)
    await waitUntilActive(client)
    const other = createClient()
    const closed = waitForClose(other.connection.stream)
    other.cancel(client, query)
    await error
    await closed
  },
  'cancelled-queued': async (client) => {
    const slow = client.query('SELECT pg_sleep(0.005)')
    const query = new pg.Query('SELECT 1')
    client.query(query)
    createClient().cancel(client, query)
    await slow
  },
  'queued-queries': (client) => Promise.all(Array.from({ length: 5 }, () => client.query('SELECT 1'))),
  'copy-unsupported': (client) => expectError(() => client.query('COPY items FROM STDIN')),
  'type-parser': async (client) => {
    client.setTypeParser(20, BigInt)
    await client.query('SELECT 1::bigint')
  },
}
for (const [operation, run] of Object.entries(operations)) {
  let client: any
  scenarios[`query-${operation}`] = { setup: async () => void (client = await connect()), run: () => run(client) }
}
for (const operation of [
  'simple',
  'parameters',
  'prepared',
  'syntax-error',
  'prepared-parse-error-unique-names',
  'value-conversion-error',
  'queued-queries',
]) {
  let client: any
  scenarios[`pipeline-${operation}`] = {
    setup: async () => void (client = await connect({ pipeline: true })),
    run: () => Promise.all([operations[operation](client), client.query('SELECT 1')]),
  }
  let ssl: any
  scenarios[`ssl-${operation}`] = {
    setup: async () => void (ssl = await connect({ ssl: { ca: cert, checkServerIdentity: noop } })),
    run: () => operations[operation](ssl),
  }
}
