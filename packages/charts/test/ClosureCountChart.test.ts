import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@jest/globals'
import * as Charts from '../src/parts/Charts/Charts.ts'
import * as chart from '../src/parts/CreateClosureCountChart/CreateClosureCountChart.ts'

test('closure-count reads after counts and is registered for the main page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'closure-count-'))
  try {
    expect(await chart.getData(root)).toEqual([])
    const folder = join(root, 'closure-count')
    await mkdir(folder)
    await writeFile(join(folder, 'editor-open.json'), JSON.stringify({ closureCount: { before: 100, after: 120 } }))
    await writeFile(join(folder, 'settings-open.json'), JSON.stringify({ closureCount: { before: 80, after: 80 } }))
    expect(await chart.getData(root)).toEqual([
      { count: 120, index: 0, name: 'editor-open.json' },
      { count: 80, index: 1, name: 'settings-open.json' },
    ])
    expect(Charts.ClosureCount).toBe(chart)
    expect(chart.name).toBe('closure-count')
    expect(chart.createChart().yLabel).toBe('Closure Count')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
