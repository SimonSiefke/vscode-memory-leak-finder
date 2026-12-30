export const runtimes = ['node', 'bun']

export const skip = async (): Promise<string | undefined> => {
  try {
    await import('node:sqlite')
    return undefined
  } catch {
    return 'node:sqlite is not available'
  }
}

export const run = async () => {
  const { backup, DatabaseSync } = await import('node:sqlite')
  const database = new DatabaseSync(':memory:')
  database.exec('CREATE TABLE test (value INTEGER)')
  database.function('double', (value) => Number(value) * 2)
  database.aggregate('total', { start: 0, step: (sum: number, value: any) => sum + value })
  database.prepare('INSERT INTO test VALUES (?)').run(1)
  database.prepare('SELECT double(value), total(value) FROM test').all()
  for (const _ of database.prepare('SELECT * FROM test').iterate()) break
  const session = database.createSession()
  session.changeset()
  session.close()
  await backup(database, 'backup.db')
  database.close()
}
