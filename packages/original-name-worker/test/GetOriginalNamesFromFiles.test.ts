import { expect, test } from '@jest/globals'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getOriginalClassName } from '../src/parts/GetOriginalClassName/GetOriginalClassName.ts'
import { getOriginalClassNameFromFiles } from '../src/parts/GetOriginalClassNameFromFiles/GetOriginalClassNameFromFiles.ts'
import { getOriginalConstructorName } from '../src/parts/GetOriginalConstructorName/GetOriginalConstructorName.ts'
import { getOriginalConstructorNameFromFiles } from '../src/parts/GetOriginalConstructorNameFromFiles/GetOriginalConstructorNameFromFiles.ts'

const code = `class First {
  run() {
    return new Map()
  }
}

class Second {
  constructor() {
    this.emitter = new Emitter()
  }

  handle() {
    const listener = () => new Set()
    return listener
  }
}
`

// [line, column], zero-based lines as the worker receives them
const locations = [
  [2, 11],
  [8, 20],
  [12, 30],
  [12, 4],
  [5, 0],
] as const

const withFile = async (fn: (file: string) => Promise<void>): Promise<void> => {
  const dir = await mkdtemp(join(tmpdir(), 'original-name-worker-'))
  try {
    const file = join(dir, 'sample.ts')
    await writeFile(file, code)
    await fn(file)
  } finally {
    await rm(dir, { force: true, recursive: true })
  }
}

test('getOriginalClassNameFromFiles - matches resolving each location separately', async () => {
  await withFile(async (file) => {
    const items = locations.map(([line, column]) => ({ codePath: file, column, line }))
    const names = await getOriginalClassNameFromFiles(items)
    expect(names).toEqual(locations.map(([line, column]) => getOriginalClassName(code, line, column, 'sample.ts')))
    expect(names).toEqual(['First.run', 'Second', 'listener', 'Second.handle', 'First'])
  })
})

test('getOriginalConstructorNameFromFiles - matches resolving each location separately', async () => {
  await withFile(async (file) => {
    const items = locations.map(([line, column]) => ({ codePath: file, column, line }))
    const names = await getOriginalConstructorNameFromFiles(items)
    expect(names).toEqual(locations.map(([line, column]) => getOriginalConstructorName(code, line, column, 'sample.ts')))
    expect(names).toEqual(['Map', 'Emitter', 'Set', '', ''])
  })
})

test('getOriginalClassNameFromFiles - returns an empty name for a missing file', async () => {
  expect(await getOriginalClassNameFromFiles([{ codePath: '/does/not/exist.ts', column: 0, line: 0 }])).toEqual([''])
})
