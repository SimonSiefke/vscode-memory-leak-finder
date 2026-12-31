import { expect, test } from '@jest/globals'
import { combine } from '../src/parts/MeasureCombined/MeasureCombined.ts'

const compare = (result: unknown, isLeak: boolean, context: object | undefined) => {
  const measure = { compare: () => result, id: 'test', isLeak: () => isLeak }
  return combine(measure).compare({ test: 1 }, { test: 1 }, context)
}

test.each([
  ['a count that grows in every run', { before: 1, after: 18 }, true, true],
  ['a count that grows once', { before: 1, after: 2 }, true, false],
  ['rows that grow too little', [{ delta: 1 }], true, false],
  ['a result without numbers', [{ name: 'a' }], true, true],
  ['a diagnostic that never reports leaks', { before: 1, after: 100 }, false, false],
])('%s', async (_name, result, byDefault, withOption) => {
  expect(await compare(result, byDefault, undefined)).toEqual({ isLeak: byDefault, test: result })
  expect(await compare(result, byDefault, { runs: 17 })).toEqual({ isLeak: byDefault, test: result })
  expect(await compare(result, byDefault, { requireGrowthPerRun: true, runs: 17 })).toEqual({ isLeak: withOption, test: result })
})
