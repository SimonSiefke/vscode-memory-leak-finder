import { Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { expectError, longLivedSignal, nextEvent, noop, waitForClose } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { postgresOptions, postgresPackages, startPostgres } from './helpers/databaseServers.ts'

export const packages = { pg: '8.23.1', 'pg-query-stream': '4.17.1', ...postgresPackages }

let pg: any
let QueryStream: any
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
  ;({ default: QueryStream } = await importPackage('pg-query-stream'))
  port = await startPostgres(importPackage)
  admin = await connect()
}

const open = (client: any, text = 'SELECT generate_series(1, 500) AS n', config?: object) => client.query(new QueryStream(text, [], config))

const sink = () => new Writable({ objectMode: true, write: (_chunk, _encoding, done) => done() })

const operations: Record<string, (client: any) => Promise<unknown>> = {
  iterate: async (client) => {
    for await (const row of open(client)) row.n
  },
  'iterate-break': async (client) => {
    for await (const row of open(client)) if (row) break
  },
  'iterate-throw': (client) =>
    expectError(async () => {
      for await (const row of open(client)) throw new Error(row.n)
    }),
  'small-batches': async (client) => {
    for await (const row of open(client, undefined, { batchSize: 7 })) row.n
  },
  'row-mode-array': async (client) => {
    for await (const row of open(client, undefined, { rowMode: 'array' })) row[0]
  },
  pipeline: (client) => pipeline(open(client), sink()),
  'pipeline-signal': (client) => pipeline(open(client), sink(), { signal: longLivedSignal }),
  'pipeline-abort': async (client) => {
    const controller = new AbortController()
    const stream = open(client)
    const closed = waitForClose(stream)
    const pending = expectError(() => pipeline(stream, sink(), { signal: controller.signal }))
    stream.once('data', () => controller.abort())
    await pending
    await closed
  },
  'pipeline-sink-error': (client) =>
    expectError(() => pipeline(open(client), new Writable({ objectMode: true, write: (_c, _e, done) => done(new Error('stop')) }))),
  'destroy-unread': async (client) => {
    const stream = open(client)
    stream.destroy()
    await waitForClose(stream)
  },
  'destroy-after-data': async (client) => {
    const stream = open(client)
    await nextEvent(stream, 'data')
    stream.destroy()
    await waitForClose(stream)
  },
  'destroy-error': async (client) => {
    const stream = open(client)
    stream.on('error', noop)
    await nextEvent(stream, 'data')
    stream.destroy(new Error('stop'))
    await waitForClose(stream)
  },
  'syntax-error': async (client) => {
    const stream = open(client, 'NOPE')
    const error = nextEvent(stream, 'error')
    stream.resume()
    await error
    await client.query('SELECT 1')
  },
  'error-while-reading': async (client) => {
    const stream = open(client, 'SELECT 1 / (300 - n) FROM generate_series(1, 500) n')
    const error = nextEvent(stream, 'error')
    stream.resume()
    await error
    await client.query('SELECT 1')
  },
  'empty-result': async (client) => {
    for await (const row of open(client, 'SELECT 1 WHERE false')) row.n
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
  let pool: any
  scenarios[`pool-${operation}`] = {
    setup: () => void (pool = new pg.Pool({ ...postgresOptions, port }).on('error', noop)),
    run: async () => {
      const client = await pool.connect()
      await run(client)
      client.release()
    },
  }
}
let timeoutClient: any
Object.assign(scenarios, {
  'shared-client-query-timeout-not-reached': {
    setup: async () => void (timeoutClient = await connect({ query_timeout: 60_000 })),
    run: () => operations.iterate(timeoutClient),
  },
  'cycle-connection-lost': {
    run: async () => {
      const client = await connect()
      const stream = open(client)
      stream.on('error', noop)
      await nextEvent(stream, 'data')
      stream.pause()
      const ended = nextEvent(client, 'end')
      await admin.query('SELECT pg_terminate_backend($1)', [client.processID])
      await ended
      stream.destroy()
    },
  },
} satisfies Record<string, Scenario>)
