import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureUncachedModuleGrowth
const moduleFor = (filename: string, children: NodeJS.Module[] = []) => ({ filename, children, loaded: true }) as NodeJS.Module

test('counts distinct replaced instances once across multiple parents', () => {
  const current = moduleFor('plugin.cjs')
  const stale = moduleFor('plugin.cjs')
  const parents = [moduleFor('a.cjs', [current, stale]), moduleFor('b.cjs', [stale])]
  const result = measure.collect(parents, { 'plugin.cjs': current })
  expect(result).toEqual({ count: 1, files: [{ filename: 'plugin.cjs', count: 1, parents: ['a.cjs', 'b.cjs'] }] })
  const growth = measure.compare(measure.collect([], {}), result)
  expect(measure.isLeak(growth)).toBe(true)
  expect(measure.isLeak(measure.compare(result, result))).toBe(false)
  expect(getMeasure({ Measures }, 'uncached-module-growth')).toBe(measure)
})
