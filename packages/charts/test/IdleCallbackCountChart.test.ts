import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@jest/globals'
import * as Charts from '../src/parts/Charts/Charts.ts'
import * as chart from '../src/parts/CreateIdleCallbackCountChart/CreateIdleCallbackCountChart.ts'

test('idle-callback-count charts pending idle callbacks, including zero, and is registered for the main page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'idle-callback-count-'))
  try {
    expect(await chart.getData(root)).toEqual([])
    const folder = join(root, 'idle-callback-count')
    await mkdir(folder)
    await writeFile(
      join(folder, 'settings-open.json'),
      JSON.stringify({ idleCallbackCount: { cancelled: 0, completed: 4, pending: 0, requested: 4 } }),
    )
    await writeFile(
      join(folder, 'editor-open.json'),
      JSON.stringify({ idleCallbackCount: { cancelled: 1, completed: 5, pending: 2, requested: 8 } }),
    )
    expect(await chart.getData(root)).toEqual([
      { count: 2, index: 0, name: 'editor-open.json' },
      { count: 0, index: 1, name: 'settings-open.json' },
    ])
    expect(Charts.IdleCallbackCount).toBe(chart)
    expect(chart.name).toBe('idle-callback-count')
    expect(chart.createChart()).toEqual({ x: 'index', xLabel: 'Frontend Test', y: 'count', yLabel: 'Pending Idle Callbacks' })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
