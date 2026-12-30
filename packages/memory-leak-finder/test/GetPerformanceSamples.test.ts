import { expect, test } from '@jest/globals'
import { getPerformanceSamples } from '../src/parts/GetPerformanceSamples/GetPerformanceSamples.ts'

test('returns the performance scenario results of the test runs', () => {
  const sample = { codeMarks: [], latencyMs: 12, mode: 'warm' }
  expect(getPerformanceSamples({ testRunResults: [undefined, {}, { performanceScenario: sample }] })).toEqual([sample])
})

test('returns no samples without performance scenario results', () => {
  expect(getPerformanceSamples(undefined)).toEqual([])
  expect(getPerformanceSamples({ runs: 1 })).toEqual([])
})
