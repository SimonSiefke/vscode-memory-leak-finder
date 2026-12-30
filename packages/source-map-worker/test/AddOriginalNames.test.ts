import { expect, test } from '@jest/globals'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { addOriginalNames } from '../src/parts/AddOriginalNames/AddOriginalNames.ts'

const createItem = (codePath: string | null, name: string) => ({
  codePath,
  column: 2,
  line: 1,
  name,
  source: 'src/a.ts',
  sourcesHash: 'hash',
})

test('uses the names of the source map when there are no source files', async () => {
  const items = [createItem(null, 'a'), createItem('/not/found/b.ts', 'b')]
  expect((await addOriginalNames(items)).map((item) => item.name)).toEqual(['a', 'b'])
  expect((await addOriginalNames(items, true)).map((item) => item.name)).toEqual(['', ''])
})

test('resolves names for multiple source maps', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'add-original-names-'))
  try {
    const first = join(folder, 'first.ts')
    const second = join(folder, 'second.ts')
    await writeFile(first, 'class First {\n  run() {}\n}\n')
    await writeFile(second, 'class Second {\n  stop() {}\n}\n')
    const [resultA, resultB] = await Promise.all([addOriginalNames([createItem(first, '')]), addOriginalNames([createItem(second, '')])])
    expect(resultA[0].name).toBe('First.run')
    expect(resultB[0].name).toBe('Second.stop')
  } finally {
    await rm(folder, { force: true, recursive: true })
  }
})
