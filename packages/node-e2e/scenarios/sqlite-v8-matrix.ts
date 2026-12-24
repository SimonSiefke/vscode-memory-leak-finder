import { writeFileSync } from 'node:fs'
import v8 from 'node:v8'
import { expectError, ignoreError, noop, waitForClose } from '../src/helpers.ts'
import type { Scenario } from '../src/types.ts'

export const runtimes = ['node', 'bun']

// Bun does not support these.
export const nodeOnly = ['v8-deserializer-transfer', 'v8-promise-hook-init', 'v8-serializer', 'v8-serializer-unreleased']

export const scenarios: Record<string, Scenario> = {}
const sqlite: any = await import('node:sqlite').catch(() => undefined)
const skip = () => (sqlite ? undefined : 'node:sqlite is not available')

const schema = "CREATE TABLE t (a INTEGER PRIMARY KEY, b TEXT, c BLOB); INSERT INTO t VALUES (1, 'x', x'00'), (2, 'y', NULL)"
const insert = 'INSERT INTO t (b, c) VALUES (?, ?)'
const fail = () => {
  throw new Error('stop')
}
// Every operation with a new database that is closed, one that is only collected, and one that stays open.
const operations: Record<string, (database: any) => unknown> = {
  nothing: noop,
  exec: (database) => database.exec('SELECT * FROM t'),
  'exec-error': (database) => expectError(() => database.exec('SELECT * FROM missing')),
  'prepare-error': (database) => expectError(() => database.prepare('SELECT * FROM missing')),
  'prepare-unused': (database) => database.prepare('SELECT * FROM t'),
  'prepare-unique': (database) => database.prepare(`SELECT ${Math.random()}`).get(),
  'prepare-persistent-dynamic-columns': (database) => database.prepare(`SELECT 1 AS "column-${Math.random()}"`).all(),
  get: (database) => database.prepare('SELECT * FROM t').get(),
  'get-blob': (database) => database.prepare('SELECT zeroblob(10000) AS a').get(),
  all: (database) => database.prepare('SELECT * FROM t LIMIT 5').all(),
  'all-arrays': (database) => {
    const statement = database.prepare('SELECT * FROM t LIMIT 5')
    statement.setReturnArrays?.(true)
    statement.setReadBigInts(true)
    statement.all()
  },
  'run-error': (database) => expectError(() => database.prepare('INSERT INTO t (a) VALUES (1)').run()),
  'bind-values': (database) => database.prepare('SELECT ?, ?, ?, ?, ?').get(1, 'a'.repeat(1000), 1n, null, new Uint8Array(1000)),
  'bind-named': (database) => database.prepare('SELECT $a, :b').get({ $a: 1, ':b': 'c' }),
  'bind-unknown-named': (database) => expectError(() => database.prepare('SELECT $a').get({ $b: 1 })),
  'bind-invalid': (database) => expectError(() => database.prepare('SELECT ?').get({ a: {} }, Symbol('a'))),
  metadata: (database) => {
    const statement = database.prepare('SELECT * FROM t')
    return [statement.columns?.(), statement.sourceSQL, statement.expandedSQL]
  },
  'iterate-all': (database) => [...database.prepare('SELECT * FROM t LIMIT 5').iterate()],
  'iterate-break': (database) => {
    for (const _ of database.prepare('SELECT * FROM t').iterate()) break
  },
  'iterate-abandoned': (database) => database.prepare('SELECT * FROM t').iterate().next(),
  'iterate-throw': (database) =>
    expectError(() => {
      for (const _ of database.prepare('SELECT * FROM t').iterate()) fail()
    }),
  transaction: (database) => {
    database.exec('BEGIN')
    database.prepare(insert).run('a', new Uint8Array(100))
    database.exec('ROLLBACK')
  },
  'function-replace': (database) => {
    // Registering the same name again must release the previous callback.
    database.function('f', () => 1)
    database.prepare('SELECT f()').get()
  },
  'function-references-database': (database) => {
    database.function('f', () => (database.isOpen ? 1 : 0))
    database.prepare('SELECT f()').get()
  },
  'aggregate-references-database': (database) => {
    database.aggregate('g', { start: 0, step: (sum: number, value: number) => (database.isOpen ? sum + value : sum) })
    database.prepare('SELECT g(a) FROM t').get()
  },
  'authorizer-references-database': (database) => {
    database.setAuthorizer?.(() => (database.isOpen ? sqlite.constants.SQLITE_OK : sqlite.constants.SQLITE_DENY))
    database.prepare('SELECT 1').get()
  },
  // Objects that belong to a database and are stored on it. The callback makes the database visible in the function counts.
  'module-references-database': (database) => {
    database.createModule?.('m', {
      columns: [{ name: 'a', type: 'INTEGER' }],
      *rows() {
        yield [database.isOpen ? 1 : 0]
      },
    })
  },
  'statement-on-database': (database) => {
    database.statement = database.prepare('SELECT 1')
    database.onClose = () => {}
  },
  'iterator-on-database': (database) => {
    database.iterator = database.prepare('SELECT * FROM t').iterate()
    database.onClose = () => {}
  },
  'session-on-database': (database) => {
    database.session = database.createSession()
    database.onClose = () => {}
  },
  'tag-store-on-database': (database) => {
    if (!database.createTagStore) {
      return
    }
    database.store = database.createTagStore()
    database.row = database.store.get`SELECT 1`
    database.onClose = () => {}
  },
  'function-options': (database) => {
    database.function(
      'f',
      { deterministic: true, varargs: true, useBigIntArguments: true, directOnly: true },
      (...args: unknown[]) => args.length,
    )
    database.prepare("SELECT f(1, 2, 'a')").get()
  },
  'function-error': (database) => {
    database.function('f', fail)
    expectError(() => database.prepare('SELECT f()').get())
  },
  'function-invalid-result': (database) => {
    database.function('f', () => ({}))
    expectError(() => database.prepare('SELECT f()').get())
  },
  'function-promise-result': (database) => {
    database.function('f', () => Promise.resolve())
    expectError(() => database.prepare('SELECT f()').get())
  },
  'function-large-text': (database) => {
    database.function('f', () => 'a'.repeat(10_000))
    database.prepare('SELECT f()').get()
  },
  'function-invalid-name': (database) => expectError(() => database.function('f'.repeat(500), () => 1)),
  aggregate: (database) => {
    database.aggregate('g', { start: 0, step: (sum: number, value: number) => sum + value })
    database.prepare('SELECT g(a) FROM t').get()
  },
  'aggregate-start-function': (database) => {
    database.aggregate('g', { start: () => [], step: (list: any[], value: any) => [...list, value], result: (list: any[]) => list.length })
    database.prepare('SELECT g(a) FROM t').get()
  },
  'aggregate-groups': (database) => {
    database.aggregate('g', { start: () => ({}), step: (state: any, _: unknown) => state, result: () => 1 })
    database.prepare('SELECT g(a) FROM t GROUP BY a LIMIT 5').all()
  },
  'aggregate-groups-break': (database) => {
    database.aggregate('g', { start: () => ({ large: new Array(100).fill(0) }), step: (state: any, _: unknown) => state, result: () => 1 })
    for (const _ of database.prepare('SELECT g(a) FROM t GROUP BY a').iterate()) break
  },
  'aggregate-start-error': (database) => {
    database.aggregate('g', { start: fail, step: noop })
    expectError(() => database.prepare('SELECT g(a) FROM t').get())
  },
  'aggregate-step-error': (database) => {
    database.aggregate('g', { start: () => ({}), step: fail })
    expectError(() => database.prepare('SELECT g(a) FROM t').get())
  },
  'aggregate-result-error': (database) => {
    database.aggregate('g', { start: () => ({}), step: (state: any, _: unknown) => state, result: fail })
    expectError(() => database.prepare('SELECT g(a) FROM t').get())
  },
  'aggregate-window': (database) => {
    database.aggregate('g', {
      start: 0,
      step: (sum: number, value: number) => sum + value,
      inverse: (sum: number, value: number) => sum - value,
    })
    database.prepare('SELECT g(a) OVER (ORDER BY a ROWS 1 PRECEDING) FROM t LIMIT 5').all()
  },
  'aggregate-window-error': (database) => {
    database.aggregate('g', { start: () => ({}), step: (state: any, _: unknown) => state, inverse: fail, result: () => 1 })
    expectError(() => database.prepare('SELECT g(a) OVER (ORDER BY a ROWS 0 PRECEDING) FROM t').all())
  },
  session: (database) => {
    const session = database.createSession({ table: 't' })
    database.prepare(insert).run('a', null)
    session.changeset()
    session.patchset()
    session.close()
  },
  'session-abandoned': (database) => {
    database.createSession().changeset()
  },
  'changeset-apply': (database) => {
    const target = new sqlite.DatabaseSync(':memory:')
    target.exec(schema)
    const session = database.createSession()
    database.prepare(insert).run('a', null)
    target.applyChangeset(session.changeset(), { filter: () => true, onConflict: () => sqlite.constants.SQLITE_CHANGESET_OMIT })
    session.close()
    target.close()
  },
  'changeset-apply-error': (database) => {
    const session = database.createSession()
    database.prepare(insert).run('a', null)
    const changeset = session.changeset()
    session.close()
    expectError(() => database.applyChangeset(changeset, { onConflict: fail }))
  },
  'changeset-invalid': (database) => expectError(() => database.applyChangeset(new Uint8Array(10).fill(9))),
  authorizer: (database) => {
    database.setAuthorizer?.(() => sqlite.constants.SQLITE_OK)
    database.prepare('SELECT 1').get()
    database.setAuthorizer?.(null)
  },
  'authorizer-replaced': (database) => {
    database.setAuthorizer?.(() => sqlite.constants.SQLITE_OK)
    database.prepare('SELECT 1').get()
  },
  'authorizer-error': (database) => {
    if (!database.setAuthorizer) return
    database.setAuthorizer(fail)
    expectError(() => database.prepare('SELECT 1').get())
    database.setAuthorizer(null)
  },
  'tag-store': (database) => {
    const store = database.createTagStore?.(5)
    if (!store) return
    for (let index = 0; index < 10; index++) store.get([`SELECT ${index}`] as any)
    store.clear()
  },
  'tag-store-abandoned': (database) => {
    const store = database.createTagStore?.()
    if (store) store.all`SELECT ${1}`
  },
  serialize: (database) => database.serialize && database.deserialize(database.serialize()),
  backup: (database) => sqlite.backup(database, 'backup.db', { rate: 1, progress: noop }),
  'backup-progress-error': (database) => ignoreError(() => sqlite.backup(database, 'backup.db', { rate: 1, progress: fail })),
  'backup-invalid-path': (database) => ignoreError(() => sqlite.backup(database, 'missing/backup.db')),
  'load-extension-error': (database) => ignoreError(() => database.loadExtension('missing')),
  attach: (database) => {
    database.exec("ATTACH ':memory:' AS other")
    database.exec('DETACH other')
  },
  location: (database) => database.location?.(),
}
for (const [name, use] of Object.entries(operations)) {
  const open = (options = {}) => {
    const database = new sqlite.DatabaseSync(':memory:', { allowExtension: true, ...options })
    database.exec(schema)
    return database
  }
  scenarios[`sqlite-closed-${name}`] = {
    skip,
    async run() {
      const database = open()
      await use(database)
      await ignoreError(() => database.close())
    },
  }
  scenarios[`sqlite-collected-${name}`] = { skip, run: async () => void (await use(open())) }
  let shared: any
  scenarios[`sqlite-shared-${name}`] = {
    skip,
    setup: () => void (shared = open()),
    async run() {
      await use(shared)
      // Rows inserted by the operation are not a leak.
      await ignoreError(() => shared.exec('DELETE FROM t WHERE a > 2'))
    },
    teardown: () => void ignoreError(() => shared.close()),
  }
}
const files: Record<string, () => unknown> = {
  'file-open-close': () => {
    const database = new sqlite.DatabaseSync('file.db')
    database.exec('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS t (a)')
    database.close()
  },
  'file-read-only': () => {
    writeFileSync('read-only.db', '')
    const database = new sqlite.DatabaseSync('read-only.db', { readOnly: true, timeout: 10 })
    database.close()
  },
  'open-error': () => expectError(() => new sqlite.DatabaseSync('missing/file.db')),
  'open-later': () => {
    const database = new sqlite.DatabaseSync(':memory:', { open: false })
    database.open()
    database.close()
    database.open()
    database.close()
  },
  'use-after-close': () => {
    const database = new sqlite.DatabaseSync(':memory:')
    const statement = database.prepare('SELECT 1')
    database.close()
    expectError(() => statement.get())
  },
  'close-during-backup': async () => {
    const database = new sqlite.DatabaseSync(':memory:')
    const backup = ignoreError(() => sqlite.backup(database, 'closed.db'))
    ignoreError(() => database.close())
    await backup
  },
  dispose: () => new sqlite.DatabaseSync(':memory:')[Symbol.dispose](),
}
for (const [name, run] of Object.entries(files)) scenarios[`sqlite-${name}`] = { skip, run }

const v = v8 as any
const heap: Record<string, () => unknown> = {
  serializer: () => {
    const serializer = new v8.Serializer()
    serializer.writeHeader()
    serializer.writeValue({ a: new Uint8Array(1000) })
    serializer.writeRawBytes(Buffer.alloc(1000))
    new v8.Deserializer(serializer.releaseBuffer())
  },
  'serializer-unreleased': () => {
    const serializer = new v8.Serializer()
    serializer.writeHeader()
    serializer.writeValue('a'.repeat(10_000))
  },
  'serializer-error': () => {
    class Custom extends v8.Serializer {
      _writeHostObject() {
        throw new Error('stop')
      }
    }
    const { port1 } = new MessageChannel()
    expectError(() => new Custom().writeValue(port1))
    port1.close()
  },
  'deserializer-invalid': () => expectError(() => new v8.Deserializer(Buffer.from([255, 15, 99])).readValue()),
  'deserializer-transfer': () => {
    const deserializer = new v8.Deserializer(v8.serialize(1))
    deserializer.transferArrayBuffer(1, new ArrayBuffer(1000))
    deserializer.readHeader()
    deserializer.readValue()
  },
  'heap-snapshot-read': async () => {
    const stream = v8.getHeapSnapshot({ exposeInternals: false } as any)
    stream.once('data', () => stream.destroy())
    await waitForClose(stream)
  },
  'gc-profiler-unstopped': () => new v8.GCProfiler().start(),
  'gc-profiler-dispose': () => {
    const profiler: any = new v8.GCProfiler()
    profiler.start()
    profiler[Symbol.dispose]?.()
  },
  'cpu-profile': () => v.startCpuProfile?.().stop(),
  'cpu-profile-unstopped-dispose': () => v.startCpuProfile?.()[Symbol.dispose]?.(),
  'heap-profile': () => v.startHeapProfile?.().stop(),
  'cpp-heap-statistics': () => v.getCppHeapStatistics?.('detailed'),
  'is-string-one-byte': () => v.isStringOneByteRepresentation?.('a'),
  'promise-hook-init': async () => {
    const stop: any = v8.promiseHooks.onInit(() => {})
    await Promise.resolve()
    stop()
  },
  'set-flags': () => v8.setFlagsFromString('--allow-natives-syntax'),
}
for (const [name, run] of Object.entries(heap)) scenarios[`v8-${name}`] = { run }
