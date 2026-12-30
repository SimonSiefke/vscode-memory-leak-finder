import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@jest/globals'
import * as Charts from '../src/parts/Charts/Charts.ts'
import * as chart from '../src/parts/CreateNativeContextCountChart/CreateNativeContextCountChart.ts'

test('native-context-count reads after counts and is registered for the main page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'native-context-count-'))
  try {
    expect(await chart.getData(root)).toEqual([])
    const folder = join(root, 'native-context-count')
    await mkdir(folder)
    await writeFile(
      join(folder, 'editor-open.json'),
      JSON.stringify({ nativeContextCount: { after: 5, before: 4, delta: 1, isLeak: true } }),
    )
    await writeFile(
      join(folder, 'settings-open.json'),
      JSON.stringify({ nativeContextCount: { after: 4, before: 4, delta: 0, isLeak: false } }),
    )
    expect(await chart.getData(root)).toEqual([
      { count: 5, index: 0, name: 'editor-open.json' },
      { count: 4, index: 1, name: 'settings-open.json' },
    ])
    expect(Charts.NativeContextCount).toBe(chart)
    expect(chart.name).toBe('native-context-count')
    expect(chart.createChart().yLabel).toBe('Native Context Count')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
