import { expectError } from '../../src/helpers.ts'
import type { Scenario } from '../../src/types.ts'

export const runtimes = ['bun']

let Database: any
let shared: any
let sql: any
export const load = async () => {
  ;({ Database } = await import('bun:sqlite'))
  shared = new Database(':memory:')
  shared.run('CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT, data BLOB)')
  for (let index = 0; index < 50; index++)
    shared.run('INSERT INTO items (name, data) VALUES (?, ?)', [`name-${index}`, new Uint8Array(100)])
  sql = new Bun.SQL('sqlite://:memory:')
  await sql`CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)`
}

class Item {
  declare name: string
  get upper() {
    return this.name.toUpperCase()
  }
}

export const scenarios: Record<string, Scenario> = {}
const add = (name: string, run: () => unknown) => {
  scenarios[name] = { run }
}
const withDatabase = (name: string, run: (database: any) => unknown, close = true) =>
  add(name, async () => {
    const database = new Database(':memory:')
    database.run('CREATE TABLE a (id INTEGER PRIMARY KEY, name TEXT)')
    await run(database)
    if (close) database.close()
  })

withDatabase('open-close', () => {})
withDatabase('open-not-closed', () => {}, false)
withDatabase('open-query-not-closed', (database) => database.query('SELECT * FROM a').all(), false)
withDatabase('close-with-open-statement', (database) => database.query('SELECT * FROM a').all())
withDatabase('close-throw-on-error', (database) => {
  const statement = database.prepare('SELECT * FROM a')
  statement.all()
  statement.finalize()
  database.close(true)
})
withDatabase('serialize', (database) => Database.deserialize(database.serialize()).close())
withDatabase('serialize-not-closed', (database) => void Database.deserialize(database.serialize()))
withDatabase('transaction', (database) => {
  const insert = database.prepare('INSERT INTO a (name) VALUES (?)')
  database.transaction((names: string[]) => names.forEach((name) => insert.run(name)))(['a', 'b'])
})
withDatabase('transaction-rollback', (database) =>
  expectError(() =>
    database.transaction(() => {
      database.run("INSERT INTO a (name) VALUES ('a')")
      throw new Error('expected')
    })(),
  ),
)
withDatabase('transaction-nested', (database) => {
  const inner = database.transaction(() => database.run("INSERT INTO a (name) VALUES ('a')"))
  database.transaction(() => inner()).immediate()
})
withDatabase('iterate-break-close', (database) => {
  database.run("INSERT INTO a (name) VALUES ('a'), ('b')")
  for (const _ of database.query('SELECT * FROM a').iterate()) break
})
add('open-file', () => {
  using database = new Database('bun.sqlite', { create: true })
  database.run('PRAGMA journal_mode = WAL')
  database.run('CREATE TABLE IF NOT EXISTS a (id INTEGER)')
})
add('open-missing', () => expectError(() => new Database('missing/file.sqlite')))
add('open-readonly-missing', () => expectError(() => new Database('missing.sqlite', { readonly: true })))
add('open-invalid', async () => {
  await Bun.write('invalid.sqlite', 'x'.repeat(1000))
  using database = new Database('invalid.sqlite')
  await expectError(() => database.query('SELECT * FROM a').all())
})
add('deserialize-invalid', () => expectError(() => Database.deserialize(new Uint8Array(100)).query('SELECT * FROM a').all()))

for (const method of ['all', 'get', 'values', 'raw', 'run']) {
  add(`query-${method}`, () => shared.query('SELECT * FROM items')[method]())
  add(`prepare-${method}`, () => {
    const statement = shared.prepare('SELECT * FROM items WHERE id > ?')
    statement[method](10)
    statement.finalize()
  })
  add(`prepare-${method}-not-finalized`, () => shared.prepare('SELECT * FROM items WHERE id > ?')[method](10))
  add(`prepare-${method}-named-parameters`, () => {
    using statement = shared.prepare('SELECT * FROM items WHERE name = $name')
    statement[method]({ $name: 'name-1' })
  })
}
add('query-unique', () => shared.query(`SELECT * FROM items WHERE name = '${crypto.randomUUID()}'`).all())
add('query-as-class', () => shared.query('SELECT * FROM items').as(Item).all())
add('query-iterate', () => {
  for (const _ of shared.query('SELECT * FROM items').iterate());
})
add('query-iterate-break', () => {
  for (const _ of shared.query('SELECT * FROM items').iterate()) break
})
add('prepare-iterate-break', () => {
  for (const _ of shared.prepare('SELECT * FROM items').iterate()) break
})
add('prepare-details', () => {
  const statement = shared.prepare('SELECT * FROM items WHERE id = ?')
  statement.get(1)
  void statement.columnNames
  void statement.columnTypes
  void statement.declaredTypes
  void statement.paramsCount
  statement.toString()
  statement.finalize()
})
add('invalid-query', () => expectError(() => shared.query('SELECT * FROM missing')))
add('invalid-syntax', () => expectError(() => shared.run('invalid')))
add('invalid-binding', () => expectError(() => shared.prepare('SELECT ?').all(() => {}, 1)))
add('constraint-error', () => expectError(() => shared.run('INSERT INTO items (id) VALUES (1)')))
add('use-after-finalize', async () => {
  const statement = shared.prepare('SELECT 1')
  statement.finalize()
  await expectError(() => statement.all())
})
add('large-blob', () => shared.query('SELECT ? AS data').all(new Uint8Array(100_000)))
add('large-string', () => shared.query('SELECT ? AS data').all('é'.repeat(50_000)))
add('run-multiple', () => shared.run('CREATE TABLE IF NOT EXISTS b (id); DELETE FROM b; INSERT INTO b VALUES (1)'))

add('sql-query', () => sql`SELECT * FROM items WHERE id = ${1}`)
add('sql-query-values', () => sql`SELECT * FROM items`.values())
add('sql-query-raw', () => sql`SELECT * FROM items`.raw())
add('sql-insert-helper', () => sql`INSERT INTO items ${sql({ name: 'a' })}`)
add('sql-transaction', () => sql.begin(async (transaction: any) => transaction`SELECT 1`))
add('sql-transaction-rollback', () =>
  expectError(() =>
    sql.begin(async (transaction: any) => {
      await transaction`SELECT 1`
      throw new Error('expected')
    }),
  ),
)
add('sql-invalid', () => expectError(() => sql`SELECT * FROM missing`))
add('sql-unused-query', () => void sql`SELECT 1`)
add('sql-unsafe', () => sql.unsafe('SELECT 1; SELECT 2'))
add('sql-create-close', async () => {
  const client = new Bun.SQL('sqlite://:memory:')
  await client`SELECT 1`
  await client.close()
})
add('sql-create-unused', () => new Bun.SQL('sqlite://:memory:').close())
