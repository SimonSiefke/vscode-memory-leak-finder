import { expect, jest, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'
import type { Session } from '../src/parts/Session/Session.ts'

const measure = Measures.MeasureAbortSignalListenerCount

test('resolves abort-signal-listener-count and reports positive growth', () => {
  expect(getMeasure({ Measures }, 'abort-signal-listener-count')).toBe(measure)
  expect(measure.isLeak(measure.compare(3, 4))).toBe(true)
  expect(measure.isLeak(measure.compare(3, 3))).toBe(false)
})

test('releases the baseline signals even when the inspector fails', async () => {
  const invoke = jest.fn(async (command: string, _params: { objectGroup: string }) => {
    if (command === 'Runtime.queryObjects') throw new Error('query failed')
    return { result: { result: { type: 'object', objectId: 'prototype' } } }
  })
  const args = measure.create({ invoke } as unknown as Session)
  await expect(measure.start(...args)).rejects.toThrow('query failed')
  expect(invoke).toHaveBeenLastCalledWith('Runtime.releaseObjectGroup', { objectGroup: invoke.mock.calls[0][1].objectGroup })
})
