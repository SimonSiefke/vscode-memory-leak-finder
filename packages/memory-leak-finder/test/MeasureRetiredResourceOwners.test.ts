import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureRetiredResourceOwners/MeasureRetiredResourceOwners.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

test('registers the diagnostic under the CLI name', () => {
  expect(getMeasure({ Measures }, 'retired-resource-owners')).toBe(measure)
  expect(measure.isLeak()).toBe(false)
})

test('a scenario with no reported IDs produces an unavailable result and cleans up its snapshot', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'retired-resources-'))
  const path = join(directory, 'after.json')
  try {
    await writeFile(path, '{}')
    await expect(measure.compare({}, path, { processType: 'renderer', retiredResources: [] })).resolves.toMatchObject({
      available: false,
      processType: 'renderer',
    })
    await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally {
    await rm(directory, { force: true, recursive: true })
  }
})

test('a real inspector finds a retired model and cache entry, then drops both while log strings survive', async () => {
  const fixture = fileURLToPath(new URL('./fixtures/retired-resource-owners.mjs', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [fixture], { timeout: 45_000 })
  const { before, after } = JSON.parse(stdout)
  expect(before).toMatchObject({
    available: true,
    processType: 'node',
    runs: 3,
    ownerCount: 1,
    cacheCount: 1,
    owners: [
      { resource: 'first.json', retiredAtRun: 1, owner: 'TextModel', field: 'uri', path: expect.arrayContaining(['DemoService.active']) },
    ],
    caches: [{ resource: 'third.schema.json', retiredAtRun: 3, path: expect.arrayContaining(['DemoService.schemaCache']) }],
  })
  expect(after).toMatchObject({ available: true, ownerCount: 0, cacheCount: 0, owners: [], caches: [] })
}, 60_000)
