import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@jest/globals'
import * as Charts from '../src/parts/Charts/Charts.ts'
import * as chart from '../src/parts/CreateAudioContextCountChart/CreateAudioContextCountChart.ts'

test('audio-context-count reads counts, including zero, and is registered for the main page', async () => {
  const root = await mkdtemp(join(tmpdir(), 'audio-context-count-'))
  try {
    expect(await chart.getData(root)).toEqual([])
    const folder = join(root, 'audio-context-count')
    await mkdir(folder)
    await writeFile(join(folder, 'editor-open.json'), JSON.stringify({ audioContextCount: { before: 1, after: 3 } }))
    await writeFile(join(folder, 'settings-open.json'), JSON.stringify({ audioContextCount: { before: 0, after: 0 } }))
    expect(await chart.getData(root)).toEqual([
      { count: 3, index: 0, name: 'editor-open.json' },
      { count: 0, index: 1, name: 'settings-open.json' },
    ])
    expect(Charts.AudioContextCount).toBe(chart)
    expect(chart.createChart().yLabel).toBe('Audio Context Count')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
