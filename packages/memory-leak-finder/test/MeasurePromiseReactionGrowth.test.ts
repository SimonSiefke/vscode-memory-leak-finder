import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasurePromiseReactionGrowth
test('resolves promise-reaction-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'promise-reaction-growth')).toBe(measure)
})

test('reports fan-out and treats stable and shrinking chains as clean', () => {
  const first = { reactions: 2, promises: 1, largestChain: 2 }
  const second = { reactions: 6, promises: 1, largestChain: 6 }
  const report = measure.compare(first, second)
  expect(measure.isLeak(report)).toBe(true)
  expect(measure.summary(report)).toContain('largest chain 2 → 6')
  expect(measure.isLeak(measure.compare(first, first))).toBe(false)
  expect(measure.isLeak(measure.compare(second, first))).toBe(false)
})
