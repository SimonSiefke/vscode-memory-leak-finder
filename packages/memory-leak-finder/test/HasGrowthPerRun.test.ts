import { expect, test } from '@jest/globals'
import { hasGrowthPerRun } from '../src/parts/HasGrowthPerRun/HasGrowthPerRun.ts'

test.each([
  ['a total below the runs', { before: 10, after: 26 }, false],
  ['a total equal to the runs', { before: 10, after: 27 }, true],
  ['a total above the runs', { before: 10, after: 40 }, true],
  ['a shrinking total', { before: 10, after: 5 }, false],
  ['several totals', { before: { nodes: 1, documents: 1 }, after: { nodes: 18, documents: 1 } }, true],
  ['several small totals', { before: { nodes: 1, documents: 1 }, after: { nodes: 9, documents: 10 } }, false],
  ['a delta', { delta: 17 }, true],
  ['rows with one growing enough', [{ delta: 1 }, { delta: 17 }], true],
  ['rows that only add up to the runs', [{ delta: 9 }, { delta: 9 }], false],
  ['old counts', [{ count: 20, oldCount: 3 }], true],
  ['rows without numbers', [{ name: 'a' }], undefined],
  ['lists', { before: [1], after: [30] }, undefined],
  ['nothing', [], undefined],
  ['null', null, undefined],
])('%s', (_name, result, expected) => {
  expect(hasGrowthPerRun(result, 17)).toBe(expected)
})
