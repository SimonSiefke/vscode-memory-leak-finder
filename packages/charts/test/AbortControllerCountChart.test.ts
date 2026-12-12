import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@jest/globals'
import * as Charts from '../src/parts/Charts/Charts.ts'
import * as chart from '../src/parts/CreateAbortControllerCountChart/CreateAbortControllerCountChart.ts'

test('abort-controller-count reads after counts and is registered for the main page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'abort-controller-count-'))
  try {
    expect(await chart.getData(root)).toEqual([])
    const folder = join(root, 'abort-controller-count')
    await mkdir(folder)
    await writeFile(join(folder, 'editor-open.json'), JSON.stringify({ abortControllerCount: { before: 2, after: 3 } }))
    expect(await chart.getData(root)).toEqual([{ count: 3, index: 0, name: 'editor-open.json' }])
    expect(Charts.AbortControllerCount).toBe(chart)
    expect(chart.name).toBe('abort-controller-count')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
