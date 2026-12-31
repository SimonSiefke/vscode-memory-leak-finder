import { expect, test } from '@jest/globals'
import { createContext, runInContext, runInNewContext } from 'node:vm'
import type { Session } from '../src/parts/Session/Session.ts'
import { getActiveIntervalCount } from '../src/parts/GetActiveIntervalCount/GetActiveIntervalCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureActiveIntervalCount/MeasureActiveIntervalCount.ts'

const createSession = (context: object) =>
  ({
    async invoke(_method: string, options: any) {
      return { result: { result: { type: 'number', value: runInNewContext(options.expression, context) } } }
    },
  }) as unknown as Session

test.each([0, 3])('reads the active interval count %s', async (count) => {
  const session = createSession({ ___memoryLeakFinderGetActiveTimerCounts: () => ({ intervals: count }) })
  expect(await getActiveIntervalCount(session)).toBe(count)
  expect(getMeasure({ Measures: { measure } }, 'active-interval-count')).toBe(measure)
})

test('fails explicitly when the timer tracking is gone', async () => {
  await expect(getActiveIntervalCount(createSession({}))).rejects.toThrow('lost its timer tracking')
})

test('rejects invalid counts', async () => {
  const session = createSession({ ___memoryLeakFinderGetActiveTimerCounts: () => ({ intervals: -1 }) })
  await expect(getActiveIntervalCount(session)).rejects.toThrow('Invalid active interval count')
})

test('counts intervals in a page without startup instrumentation', async () => {
  let nextId = 1
  const context = createContext({ setTimeout: () => nextId++, setInterval: () => nextId++, clearTimeout() {}, clearInterval() {} })
  const session = {
    async invoke(_method: string, options: any) {
      const value = runInContext(options.expression, context)
      return { result: { result: { type: typeof value, value } } }
    },
  } as unknown as Session
  runInContext('setInterval(() => {}, 1000)', context)
  await measure.prepare(session)
  runInContext('globalThis.first = setInterval(() => {}, 1000)', context)
  // Starting again keeps the timers that were tracked during the warmup.
  const before = await measure.start(session, '')
  expect(before).toBe(1)
  runInContext('setInterval(() => {}, 1000); setInterval(() => {}, 1000); clearInterval(first)', context)
  const after = await measure.stop(session, '')
  expect(after).toBe(2)
  expect(measure.isLeak(measure.compare(before, after))).toBe(true)
})
