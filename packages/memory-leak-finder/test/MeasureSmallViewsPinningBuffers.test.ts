import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'
import * as measure from '../src/parts/MeasureSmallViewsPinningBuffers/MeasureSmallViewsPinningBuffers.ts'

test('resolves small-views-pinning-buffers as an informational measure', () => {
  expect(getMeasure({ Measures }, 'small-views-pinning-buffers')).toBe(measure)
  expect(measure.isLeak()).toBe(false)
})

test('matches real V8 view ranges to owner paths, counts overlaps once, and releases inspector handles', async () => {
  const script = fileURLToPath(new URL('./fixtures/small-views.mjs', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [script], { timeout: 50000 })
  const { growth, released, poolSize, ownerLookups } = JSON.parse(stdout) as {
    ownerLookups: number
    poolSize: number
    growth: ReturnType<typeof measure.compare>
    released: ReturnType<typeof measure.compare>
  }
  expect(ownerLookups).toBeGreaterThanOrEqual(2)
  const mib = 1024 * 1024
  const find = (size: number) => growth.after.stores.find((store) => store.bytes === size * mib)
  expect(find(9)).toMatchObject({ coveredBytes: null, status: 'unknown', uncoveredBytes: null })
  expect(find(8)).toMatchObject({ coveredBytes: 32, status: 'pinned', uncoveredBytes: 8 * mib - 32 })
  expect(find(8)?.path.map((step) => step.property)).toContain('small')
  expect(find(7)).toMatchObject({ coveredBytes: 48, status: 'pinned', viewCount: 2, uncoveredBytes: 7 * mib - 48 })
  expect(find(6)).toMatchObject({ coveredBytes: 32, status: 'independent' })
  expect(find(5)).toBeUndefined()
  expect(find(4)).toBeUndefined()
  expect(find(3)).toMatchObject({ status: 'shared', coveredBytes: null })
  expect(find(2)).toMatchObject({ status: 'unknown', viewCount: 4097, coveredBytes: null })
  if (poolSize >= 64 * 1024) {
    expect(growth.after.stores.find((store) => store.path.at(-1)?.property === 'pool')).toMatchObject({ status: 'possiblePool' })
  }
  expect(growth.delta).toBe(15 * mib - 80)
  expect(released.delta).toBe(-growth.delta)
}, 60000)
