import { expect, test } from '@jest/globals'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ParsedFileCache } from '../src/parts/ParsedFile/ParsedFile.ts'
import { parseFile, readParsedFile } from '../src/parts/ParsedFile/ParsedFile.ts'

test('parseFile - returns the ast for valid code', () => {
  const parsed = parseFile('class A {}')
  expect(parsed.code).toBe('class A {}')
  expect(parsed.ast?.type).toBe('File')
})

test('parseFile - keeps the code without an ast when it is empty', () => {
  expect(parseFile('')).toEqual({ ast: undefined, code: '' })
})

test('readParsedFile - reads and parses each file only once per cache', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'original-name-worker-'))
  try {
    const file = join(dir, 'a.ts')
    await writeFile(file, 'class A {}')
    const cache: ParsedFileCache = new Map()
    const first = await readParsedFile(file, cache)
    await writeFile(file, 'class B {}')
    const second = await readParsedFile(file, cache)
    expect(second).toBe(first)
    expect(second.code).toBe('class A {}')
    const fresh = await readParsedFile(file, new Map())
    expect(fresh.code).toBe('class B {}')
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
})
