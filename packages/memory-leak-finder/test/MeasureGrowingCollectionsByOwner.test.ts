import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { sampleCollections } from '../src/parts/CollectionCensus/CollectionCensus.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureGrowingCollectionsByOwner/MeasureGrowingCollectionsByOwner.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'
import type { Session } from '../src/parts/Session/Session.ts'

test('registers the diagnostic under the CLI name', () => {
  expect(getMeasure({ Measures }, 'growing-collections-by-owner')).toBe(measure)
  expect(measure.isLeak()).toBe(false)
})

test('bypasses instance size and key getters, skips lookalikes and drops temporary growth', () => {
  const tracker: ThisParameterType<typeof sampleCollections> = { histories: new WeakMap(), nextId: 1 }
  const map = new Map<number, string>()
  const fail = () => {
    throw new Error('application code invoked')
  }
  Object.defineProperties(map, { size: { get: fail }, keys: { get: fail } })
  const sample = (run: number) => sampleCollections.call(tracker, [map, Object.create(Map.prototype)], 'Map', run)
  expect(sample(0)).toEqual([])
  map.set(42, 'private value')
  expect(sample(1)).toEqual([{ delta: 1, firstRun: 0, id: 1, kind: 'Map', oldestSampledKeyRun: null, sizes: [0, 1], size: 1 }])
  map.clear()
  expect(sample(2)).toEqual([])
})

test('rechecks the final sample after settling without duplicating a run', () => {
  const tracker: ThisParameterType<typeof sampleCollections> = { histories: new WeakMap(), nextId: 1 }
  const set = new Set<number>()
  sampleCollections.call(tracker, [set], 'Set', 0, false)
  set.add(1)
  set.add(2)
  expect(sampleCollections.call(tracker, [set], 'Set', 1, false)).toEqual([])
  set.delete(2)
  expect(sampleCollections.call(tracker, [set], 'Set', 1, true)).toMatchObject([{ delta: 1, sizes: [0, 1] }])
})

test('releases the query group, tracker and profiler on failed initialization', async () => {
  const calls: string[] = []
  const session = {
    async invoke(method: string) {
      calls.push(method)
      if (method === 'Runtime.queryObjects') throw new Error('query failed')
      if (method === 'Runtime.evaluate') return { result: { result: { type: 'object', objectId: 'target' } } }
      return { result: {} }
    },
  } as unknown as Session
  const args = measure.create(session)
  await expect(measure.start(...args)).rejects.toThrow('query failed')
  await measure.releaseResources(...args)
  expect(calls.slice(-3)).toEqual(['Runtime.releaseObjectGroup', 'Runtime.releaseObjectGroup', 'HeapProfiler.disable'])
})

test('a live Node inspector distinguishes opposing map deltas, growing sets, collected maps and replacements', async () => {
  const fixture = fileURLToPath(new URL('./fixtures/growing-collections-by-owner.mjs', import.meta.url))
  const { stdout } = await promisify(execFile)(process.execPath, [fixture], { timeout: 45_000 })
  const report = JSON.parse(stdout)
  expect(report.collected).toBe(true)
  expect(report.growing).toHaveLength(2)
  expect(report.growing).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'Map', delta: 3, sizes: [0, 1, 2, 3], ownerPath: expect.arrayContaining(['DemoService.growing']) }),
      expect.objectContaining({
        kind: 'Set',
        delta: 3,
        sizes: [1, 2, 3, 4],
        oldestSampledKeyRun: 0,
        ownerPath: expect.arrayContaining(['DemoService.set']),
      }),
    ]),
  )
  expect(report.created).toMatchObject([{ firstRun: 3, delta: 0, sizes: [1], ownerPath: expect.arrayContaining(['DemoService.replaced']) }])
}, 60_000)
