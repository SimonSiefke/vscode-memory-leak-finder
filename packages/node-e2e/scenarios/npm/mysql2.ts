import { Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { callback, expectError, ignoreError, nextEvent, noop } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'
import { createProxy, getFreePort, mysqlPackages, startMysql } from './helpers/databaseServers.ts'

export const packages = { mysql2: '3.27.0', ...mysqlPackages }

let mysql: any
let promise: any
let port = 0
let closedPort = 0
let proxy: Awaited<ReturnType<typeof createProxy>>
let admin: any
let counter = 0

const base = () => ({ host: '127.0.0.1', port, user: 'root', database: 'dbdata' })

const connect = async (options: object = {}) => {
  const connection = await promise.createConnection({ ...base(), ...options })
  connection.on('error', noop)
  return connection
}

const createPool = (options: object = {}) => promise.createPool({ ...base(), connectionLimit: 3, ...options })

const waitForEnd = (connection: any): Promise<unknown> => nextEvent(connection.connection.stream, 'close')

const kill = (connection: any) => admin.query(`KILL ${connection.connection.threadId}`)

const waitUntilSleeping = async (connection: any) => {
  while (true) {
    const [rows] = await admin.query('SELECT state FROM information_schema.processlist WHERE id = ?', [connection.connection.threadId])
    if (rows[0]?.STATE === 'User sleep' || rows[0]?.state === 'User sleep') return
  }
}

export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ default: mysql } = await importPackage('mysql2'))
  ;({ default: promise } = await importPackage('mysql2/promise'))
  port = await startMysql()
  closedPort = await getFreePort()
  proxy = await createProxy(port)
  admin = await connect()
  await admin.query('CREATE TABLE items (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(50) UNIQUE)')
  await admin.query('CREATE TABLE numbers (n INT PRIMARY KEY)')
  await admin.query('INSERT INTO numbers VALUES ?', [Array.from({ length: 1000 }, (_, i) => [i])])
}

const connections: Record<string, { options?: () => object; after?: (connection: any) => unknown }> = {
  plain: {},
  ssl: { options: () => ({ ssl: { rejectUnauthorized: false } }) },
  compress: { options: () => ({ compress: true }), after: (connection) => connection.query('SELECT * FROM numbers') },
  pipelining: {
    options: () => ({ pipelining: 5 }),
    after: (connection) => Promise.all([connection.query('SELECT 1'), connection.query('SELECT 2')]),
  },
  prepared: { after: (connection) => connection.execute('SELECT ?', [1]) },
  'in-transaction': { after: (connection) => connection.beginTransaction() },
  'keep-alive-disabled': { options: () => ({ enableKeepAlive: false, connectTimeout: 60_000 }) },
}

const endings: Record<string, (connection: any) => Promise<unknown>> = {
  end: (connection) => connection.end(),
  destroy: async (connection) => {
    const closed = waitForEnd(connection)
    connection.destroy()
    await closed
  },
  'destroy-active-query': async (connection) => {
    const closed = waitForEnd(connection)
    connection.query('SELECT SLEEP(0.01)').catch(noop)
    connection.destroy()
    await closed
  },
  'server-kills': async (connection) => {
    const closed = waitForEnd(connection)
    await kill(connection)
    await closed
  },
  'server-kills-active-query': async (connection) => {
    const pending = expectError(() => connection.query('SELECT SLEEP(60)'))
    await waitUntilSleeping(connection)
    const closed = waitForEnd(connection)
    await kill(connection)
    await Promise.all([pending, closed])
  },
}

export const scenarios: Record<string, Scenario> = {}

for (const [connection, { after, options }] of Object.entries(connections)) {
  for (const [ending, end] of Object.entries(endings)) {
    scenarios[`connection-${connection}-${ending}`] = {
      run: async () => {
        const client = await connect(options?.())
        await after?.(client)
        await end(client)
      },
    }
  }
}

const others: Record<string, () => Promise<unknown>> = {
  refused: () => expectError(() => connect({ port: closedPort })),
  'wrong-password': () => expectError(() => connect({ user: 'nobody', password: 'wrong' })),
  'unknown-database': () => expectError(() => connect({ database: 'missing' })),
  timeout: async () => {
    proxy.setForwarding(false)
    await expectError(() => connect({ port: proxy.port, connectTimeout: 5 }))
    proxy.setForwarding(true)
  },
  'lost-while-connecting': async () => {
    proxy.setForwarding(false)
    const pending = expectError(() => connect({ port: proxy.port }))
    setTimeout(proxy.cut, 5)
    await pending
    proxy.setForwarding(true)
  },
  'end-twice': async () => {
    const connection = await connect()
    await connection.end()
    await ignoreError(() => connection.end())
  },
  'query-after-end': async () => {
    const connection = await connect()
    await connection.end()
    await expectError(() => connection.query('SELECT 1'))
  },
  'core-callbacks': async () => {
    const connection = mysql.createConnection(base())
    await callback((done) => connection.connect(done))
    await callback((done) => connection.query('SELECT 1', done))
    await callback((done) => connection.end(done))
  },
  'lost-with-query-timeout': async () => {
    const connection = await connect({ port: proxy.port })
    const pending = expectError(() => connection.query({ sql: 'SELECT SLEEP(60)', timeout: 60_000 }))
    proxy.cut()
    await pending
  },
}
for (const [name, run] of Object.entries(others)) scenarios[`connection-${name}`] = { run }

const sink = () => new Writable({ objectMode: true, write: (_chunk, _encoding, done) => done() })

const operations: Record<string, (connection: any) => Promise<unknown>> = {
  query: (connection) => connection.query('SELECT 1'),
  'query-values': (connection) => connection.query('SELECT ?, ?', ['a', new Date()]),
  'query-unique-text': (connection) => connection.query(`SELECT ${counter++} AS a`),
  'query-named-placeholders': (connection) => connection.query({ sql: 'SELECT :a', namedPlaceholders: true }, { a: 1 }),
  'query-type-cast': (connection) => connection.query({ sql: 'SELECT 1', typeCast: (_field: any, next: any) => next() }),
  'query-rows-as-array': (connection) => connection.query({ sql: 'SELECT * FROM numbers LIMIT 5', rowsAsArray: true }),
  'query-error': (connection) => expectError(() => connection.query('NOPE')),
  'query-timeout-not-reached': (connection) => connection.query({ sql: 'SELECT 1', timeout: 60_000 }),
  'query-timeout-error': (connection) => expectError(() => connection.query({ sql: 'NOPE', timeout: 60_000 })),
  'query-timeout-reached': async (connection) => {
    await expectError(() => connection.query({ sql: 'SELECT SLEEP(0.02)', timeout: 5 }))
    await connection.query('SELECT 1')
  },
  'query-killed': async (connection) => {
    const pending = connection.query('SELECT SLEEP(60)')
    await waitUntilSleeping(connection)
    await admin.query(`KILL QUERY ${connection.connection.threadId}`)
    await pending
  },
  'constraint-error': async (connection) => {
    await connection.query("INSERT IGNORE INTO items (name) VALUES ('same')")
    await expectError(() => connection.query('INSERT INTO items (name) VALUES (?)', ['same']))
  },
  execute: (connection) => connection.execute('SELECT ?', [1]),
  'execute-error': (connection) => expectError(() => connection.execute('SELECT nope', [])),
  'execute-runtime-error': (connection) => expectError(() => connection.execute('INSERT INTO numbers VALUES (?)', [1])),
  'execute-invalid-values': (connection) => expectError(() => connection.execute('SELECT ?', [undefined])),
  'execute-unprepare': async (connection) => {
    const sql = `SELECT ${counter++} AS value, ?`
    await connection.execute(sql, [1])
    connection.unprepare(sql)
  },
  'prepare-close': async (connection) => {
    const statement = await connection.prepare('SELECT ?')
    await statement.execute([1])
    await statement.close()
  },
  'prepare-error': (connection) => expectError(() => connection.prepare('SELECT nope')),
  'transaction-commit': async (connection) => {
    await connection.beginTransaction()
    await connection.query('INSERT INTO items (name) VALUES (NULL)')
    await connection.commit()
  },
  'transaction-rollback': async (connection) => {
    await connection.beginTransaction()
    await connection.query('INSERT INTO items (name) VALUES (NULL)')
    await expectError(() => connection.query('NOPE'))
    await connection.rollback()
  },
  ping: (connection) => connection.ping(),
  reset: (connection) => connection.reset(),
  'change-user': (connection) => connection.changeUser({ user: 'root', database: 'dbdata' }),
  'queued-queries': (connection) => Promise.all(Array.from({ length: 5 }, () => connection.query('SELECT 1'))),
  'core-events': async (connection) => {
    const query = connection.connection.query('SELECT * FROM numbers LIMIT 5')
    query.on('result', noop).on('fields', noop)
    await nextEvent(query, 'end')
  },
  'core-events-error': async (connection) => {
    const query = connection.connection.query('NOPE')
    await nextEvent(query, 'error')
  },
  stream: (connection) => pipeline(connection.connection.query('SELECT * FROM numbers').stream(), sink()),
  'stream-execute': (connection) => pipeline(connection.connection.execute('SELECT * FROM numbers WHERE n > ?', [5]).stream(), sink()),
  'stream-iterate-break': async (connection) => {
    for await (const row of connection.connection.query('SELECT * FROM numbers').stream()) if (row) break
    await connection.query('SELECT 1')
  },
  'stream-destroy': async (connection) => {
    const stream = connection.connection.query('SELECT * FROM numbers').stream()
    await nextEvent(stream, 'data')
    stream.destroy()
    await connection.query('SELECT 1')
  },
  'stream-error': async (connection) => {
    const stream = connection.connection.query('NOPE').stream()
    const error = nextEvent(stream, 'error')
    stream.resume()
    await error
  },
  'large-result': (connection) => connection.query('SELECT * FROM numbers a, numbers b LIMIT 5000'),
  'listener-removed': async (connection) => {
    const listener = () => {}
    connection.on('enqueue', listener)
    connection.off('enqueue', listener)
  },
}

for (const [operation, run] of Object.entries(operations)) {
  let connection: any
  scenarios[`shared-${operation}`] = { setup: async () => void (connection = await connect()), run: () => run(connection) }
}
for (const operation of [
  'query',
  'query-error',
  'execute',
  'execute-error',
  'execute-unprepare',
  'queued-queries',
  'query-timeout-not-reached',
]) {
  for (const [name, options] of Object.entries({
    ssl: { ssl: { rejectUnauthorized: false } },
    compress: { compress: true },
    pipelining: { pipelining: 4 },
  })) {
    let connection: any
    scenarios[`shared-${name}-${operation}`] = {
      setup: async () => void (connection = await connect(options)),
      run: () => Promise.all([operations[operation](connection), connection.query('SELECT 1')]),
    }
  }
}

let limited: any
scenarios['shared-execute-more-statements-than-limit'] = {
  setup: async () => void (limited = await connect({ maxPreparedStatements: 5 })),
  run: () => limited.execute(`SELECT ${counter++} AS value, ?`, [1]),
}

const poolOperations: Record<string, (pool: any) => Promise<unknown>> = {
  query: (pool) => pool.query('SELECT 1'),
  'query-error': (pool) => expectError(() => pool.query('NOPE')),
  execute: (pool) => pool.execute('SELECT ?', [1]),
  'execute-error': (pool) => expectError(() => pool.execute('SELECT nope')),
  concurrent: (pool) => Promise.all(Array.from({ length: 8 }, () => pool.query('SELECT 1'))),
  'get-release': async (pool) => {
    const connection = await pool.getConnection()
    await connection.query('SELECT 1')
    connection.release()
  },
  'get-release-twice': async (pool) => {
    const connection = await pool.getConnection()
    connection.release()
    connection.release()
  },
  'get-destroy': async (pool) => {
    const connection = await pool.getConnection()
    const closed = waitForEnd(connection)
    connection.destroy()
    await closed
  },
  'get-listener-removed': async (pool) => {
    const connection = await pool.getConnection()
    const listener = () => {}
    connection.on('error', listener)
    await connection.query('SELECT 1')
    connection.off('error', listener)
    connection.release()
  },
  transaction: async (pool) => {
    const connection = await pool.getConnection()
    await connection.beginTransaction()
    await connection.query('SELECT 1')
    await connection.rollback()
    connection.release()
  },
  'idle-connection-killed': async (pool) => {
    const connection = await pool.getConnection()
    const closed = waitForEnd(connection)
    connection.release()
    await kill(connection)
    await closed
  },
  'used-connection-killed': async (pool) => {
    const connection = await pool.getConnection()
    const pending = expectError(() => connection.query('SELECT SLEEP(60)'))
    await waitUntilSleeping(connection)
    await kill(connection)
    await pending
    connection.release()
  },
  stream: (pool) => pipeline(pool.pool.query('SELECT * FROM numbers').stream(), sink()),
  'promise-wrapper': (pool) => pool.pool.promise().query('SELECT 1'),
}
for (const [option, options] of Object.entries({
  default: {},
  'reset-on-release': { resetOnRelease: true },
  'idle-limit': { maxIdle: 1, idleTimeout: 5 },
  'graceful-end': { gracefulEnd: true },
  ssl: { ssl: { rejectUnauthorized: false } },
})) {
  for (const [operation, run] of Object.entries(poolOperations)) {
    let pool: any
    scenarios[`pool-shared-${option}-${operation}`] = { setup: () => void (pool = createPool(options)), run: () => run(pool) }
    if (option !== 'default' && operation !== 'query') continue
    scenarios[`pool-cycle-${option}-${operation}`] = {
      run: async () => {
        const pool = createPool(options)
        await run(pool)
        await pool.end()
      },
    }
  }
}

const poolOthers: Record<string, () => Promise<unknown>> = {
  'end-unused': () => createPool().end(),
  'end-while-checked-out': async () => {
    const pool = createPool()
    const connection = await pool.getConnection()
    await pool.end()
    connection.release()
  },
  'end-with-waiting': async () => {
    const pool = createPool({ connectionLimit: 1 })
    const connection = await pool.getConnection()
    const waiting = expectError(() => pool.getConnection())
    await pool.end()
    await waiting
    connection.release()
  },
  refused: async () => {
    const pool = createPool({ port: closedPort })
    await expectError(() => pool.query('SELECT 1'))
    await pool.end()
  },
}
for (const [name, run] of Object.entries(poolOthers)) scenarios[`pool-cycle-${name}`] = { run }

const poolFailures: Record<string, { options: () => object; run: (pool: any) => Promise<unknown> }> = {
  refused: { options: () => ({ port: closedPort }), run: (pool) => expectError(() => pool.query('SELECT 1')) },
  'no-connections-available': {
    options: () => ({ connectionLimit: 1, waitForConnections: false }),
    run: async (pool) => {
      const connection = await pool.getConnection()
      await expectError(() => pool.getConnection())
      connection.release()
    },
  },
  'queue-limit': {
    options: () => ({ connectionLimit: 1, queueLimit: 1 }),
    run: async (pool) => {
      const connection = await pool.getConnection()
      const waiting = pool.query('SELECT 1')
      await expectError(() => pool.getConnection())
      connection.release()
      await waiting
    },
  },
  'connection-lost': {
    options: () => ({ port: proxy.port }),
    run: async (pool) => {
      const connection = await pool.getConnection()
      const pending = expectError(() => connection.query('SELECT SLEEP(60)'))
      proxy.cut()
      await pending
      connection.release()
    },
  },
  'connect-timeout': {
    options: () => ({ port: proxy.port, connectTimeout: 5 }),
    run: async (pool) => {
      proxy.setForwarding(false)
      await expectError(() => pool.query('SELECT 1'))
      proxy.setForwarding(true)
    },
  },
}
for (const [name, { options, run }] of Object.entries(poolFailures)) {
  let pool: any
  scenarios[`pool-shared-failure-${name}`] = { setup: () => void (pool = createPool(options())), run: () => run(pool) }
}

const createCluster = (options: object = {}) => {
  const cluster = promise.createPoolCluster(options)
  cluster.add('MASTER', { ...base(), connectionLimit: 2 })
  cluster.add('REPLICA1', { ...base(), connectionLimit: 2 })
  return cluster
}
const useCluster = async (cluster: any) => {
  const connection = await cluster.getConnection('REPLICA*', 'RANDOM')
  await connection.query('SELECT 1')
  connection.release()
  await cluster.of('*').query('SELECT 1')
}
let cluster: any
let changingCluster: any
Object.assign(scenarios, {
  'cluster-shared-query': { setup: () => void (cluster = createCluster()), run: () => useCluster(cluster) },
  'cluster-cycle-query': {
    run: async () => {
      const cluster = createCluster()
      await useCluster(cluster)
      await cluster.end()
    },
  },
  'cluster-shared-node-added-removed': {
    setup: () => void (changingCluster = createCluster()),
    run: async () => {
      const name = 'REPLICA'
      changingCluster.add(name, { ...base(), connectionLimit: 1 })
      const connection = await changingCluster.getConnection(name)
      connection.release()
      const closed = waitForEnd(connection)
      changingCluster.poolCluster.remove(name)
      await closed
    },
  },
  'cluster-cycle-node-refused': {
    run: async () => {
      const cluster = promise.createPoolCluster({ canRetry: false, removeNodeErrorCount: 1 })
      cluster.on('warn', noop)
      cluster.add('BROKEN', { ...base(), port: closedPort })
      await expectError(() => cluster.getConnection('BROKEN'))
      await cluster.end()
    },
  },
} satisfies Record<string, Scenario>)
