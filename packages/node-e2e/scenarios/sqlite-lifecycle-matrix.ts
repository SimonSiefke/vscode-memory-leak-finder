import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import type { DatabaseSync, StatementSync } from 'node:sqlite'
import type { Scenario, Scenarios } from '../src/types.ts'

const sqlite = await import('node:sqlite').catch(() => undefined)
class Payload {
  value = 1
}

// Newer SQLite APIs are not in all versions of @types/node yet.
interface Database extends DatabaseSync {
  createModule(
    name: string,
    options: {
      columns: { name: string; type: string; hidden?: boolean }[]
      rows: (...args: number[]) => Iterable<unknown[]>
    },
  ): void
  prepare(sql: string): StatementSync & { close(): void }
}
const database = (setup: (db: Database) => Scenario['run'], method?: keyof Database & string): Scenario => {
  let db: Database
  let run: Scenario['run']
  return {
    skip() {
      if (!sqlite) return 'node:sqlite unavailable'
      if (method && !(method in sqlite.DatabaseSync.prototype)) return 'SQLite ' + method + ' unavailable'
      return undefined
    },
    setup() {
      db = new sqlite!.DatabaseSync(':memory:') as Database
      run = setup(db)
    },
    run: () => run(),
    teardown() {
      db.close()
    },
  }
}

const virtualTable = (test: (db: Database, closed: () => number) => Scenario['run']) =>
  database((db) => {
    let closed = 0
    db.createModule('items', {
      columns: [
        { name: 'value', type: 'INTEGER' },
        { name: 'fail', type: 'INTEGER', hidden: true },
      ],
      *rows(fail) {
        const payload = new Payload()
        try {
          yield [payload.value]
          if (fail) throw new Error('row failed')
          yield [payload.value + 1]
        } finally {
          closed++
        }
      },
    })
    return test(db, () => closed)
  }, 'createModule')

export const scenarios: Scenarios = {
  'sqlite-vtab-limit': virtualTable((db, closed) => {
    const statement = db.prepare('SELECT * FROM items(0) LIMIT 1')
    return () => {
      const before = closed()
      assert.equal(statement.all().length, 1)
      assert.equal(closed(), before + 1)
    }
  }),
  'sqlite-vtab-rescan': database((db) => {
    db.createModule('buffers', {
      columns: [
        { name: 'data', type: 'BLOB' },
        { name: 'n', type: 'INTEGER', hidden: true },
      ],
      *rows(n) {
        yield [new Uint8Array(65536).fill(n)]
      },
    })
    const statement = db.prepare('WITH input(n) AS (VALUES (1),(2),(3)) SELECT data FROM input CROSS JOIN buffers(input.n)')
    return () =>
      assert.deepEqual(
        statement.all().map((row) => (row.data as Uint8Array)[0]),
        [1, 2, 3],
      )
  }, 'createModule'),
  'sqlite-vtab-generator-error': virtualTable((db) => {
    const statement = db.prepare('SELECT * FROM items(?)')
    return () => {
      assert.throws(() => statement.all(1), /row failed/)
      assert.equal(statement.all(0).length, 2)
    }
  }),
  'sqlite-vtab-interleaved': virtualTable((db, closed) => {
    const a = db.prepare('SELECT * FROM items(0)')
    const b = db.prepare('SELECT * FROM items(0)')
    return () => {
      const before = closed()
      const first = a.iterate()
      const second = b.iterate()
      first.next()
      second.next()
      first.return!()
      assert.equal(closed(), before + 1)
      assert.equal(second.next().value?.value, 2)
      assert(second.next().done)
      assert.equal(closed(), before + 2)
    }
  }),
  'sqlite-tag-store-active-eviction': database((db) => {
    const store = db.createTagStore(1)
    return () => {
      const rows = store.iterate`SELECT 1 AS n UNION ALL SELECT 2`
      assert.equal(rows.next().value?.n, 1)
      store.get`SELECT 3`
      assert.equal(rows.next().value?.n, 2)
      assert(rows.next().done)
      store.clear()
    }
  }, 'createTagStore'),
  'sqlite-deserialize-old-statement': database((db) => {
    db.exec('CREATE TABLE data(n); INSERT INTO data VALUES(42)')
    const image = db.serialize()
    return () => {
      const old = db.prepare('SELECT * FROM data')
      db.deserialize(image)
      assert.throws(() => old.get(), { code: 'ERR_INVALID_STATE' })
      assert.equal(db.prepare('SELECT * FROM data').get()?.n, 42)
    }
  }, 'deserialize'),
  'sqlite-schema-reprepare': database((db) => {
    db.exec('CREATE TABLE t(a)')
    const statement = db.prepare('SELECT * FROM t')
    return () => {
      for (const columns of ['a,b', 'a']) {
        db.exec(`DROP TABLE t; CREATE TABLE t(${columns})`)
        statement.all()
        assert.equal(statement.columns().length, columns.split(',').length)
      }
    }
  }),
  'sqlite-close-idle-in-function': {
    ...database((db) => {
      let idle: ReturnType<Database['prepare']>
      db.function('release_idle', () => {
        idle.close()
        return 1
      })
      return () => {
        idle = db.prepare('SELECT 2')
        const outer = db.prepare('SELECT release_idle() AS n')
        assert.equal(outer.get()?.n, 1)
        outer.close()
        const next = db.prepare('SELECT 3 AS n')
        assert.equal(next.get()?.n, 3)
        next.close()
      }
    }),
    skip: () => (sqlite && 'close' in sqlite.StatementSync.prototype ? undefined : 'statement.close unavailable'),
  },
  'sqlite-changeset-filter': database((db) => {
    db.exec('CREATE TABLE a(n PRIMARY KEY); CREATE TABLE b(n PRIMARY KEY)')
    const session = db.createSession()
    db.exec('INSERT INTO a VALUES(1); INSERT INTO b VALUES(1)')
    const changes = session.changeset()
    session.close()
    db.exec('DELETE FROM a; DELETE FROM b')
    const count = db.prepare('SELECT count(*) AS n FROM (SELECT * FROM a UNION ALL SELECT * FROM b)')
    return () => {
      const payload = new Payload()
      let filtered = 0
      db.applyChangeset(changes, {
        filter() {
          filtered++
          return payload.value === 0
        },
      })
      assert.equal(filtered, 2)
      assert.equal(count.get()?.n, 0)
    }
  }),
  'sqlite-backup-concurrent': database((db) => {
    db.exec('CREATE TABLE data AS SELECT zeroblob(32768) AS bytes')
    return () =>
      Promise.all(
        ['first.db', 'second.db'].map(async (path) => {
          try {
            await sqlite!.backup(db, path, { rate: 1 })
            const copy = new sqlite!.DatabaseSync(path)
            try {
              assert.equal(copy.prepare('SELECT length(bytes) AS n FROM data').get()?.n, 32768)
            } finally {
              copy.close()
            }
          } finally {
            await rm(path, { force: true })
          }
        }),
      )
  }),
}
