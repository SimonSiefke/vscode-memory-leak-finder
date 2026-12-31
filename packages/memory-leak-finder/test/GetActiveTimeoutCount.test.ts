import { expect, test } from '@jest/globals'
import { createContext, runInContext, runInNewContext } from 'node:vm'
import type { Session } from '../src/parts/Session/Session.ts'
import { getActiveTimeoutCount } from '../src/parts/GetActiveTimeoutCount/GetActiveTimeoutCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureActiveTimeoutCount/MeasureActiveTimeoutCount.ts'

const createSession = (context: object) =>
  ({
    async invoke(_method: string, options: any) {
      return { result: { result: { type: 'number', value: runInNewContext(options.expression, context) } } }
    },
  }) as unknown as Session

test.each([0, 3])('reads the active timeout count %s', async (count) => {
  const session = createSession({ ___memoryLeakFinderGetActiveTimerCounts: () => ({ timeouts: count }) })
  expect(await getActiveTimeoutCount(session)).toBe(count)
  expect(getMeasure({ Measures: { measure } }, 'active-timeout-count')).toBe(measure)
})

test('fails explicitly when the timer tracking is gone', async () => {
  await expect(getActiveTimeoutCount(createSession({}))).rejects.toThrow('lost its timer tracking')
})

test('rejects invalid counts', async () => {
  const session = createSession({ ___memoryLeakFinderGetActiveTimerCounts: () => ({ timeouts: -1 }) })
  await expect(getActiveTimeoutCount(session)).rejects.toThrow('Invalid active timeout count')
})

test('counts timeouts in a page without startup instrumentation', async () => {
  let nextId = 1
  const context = createContext({ setTimeout: () => nextId++, setInterval: () => nextId++, clearTimeout() {}, clearInterval() {} })
  const session = {
    async invoke(_method: string, options: any) {
      const value = runInContext(options.expression, context)
      return { result: { result: { type: typeof value, value } } }
    },
  } as unknown as Session
  runInContext('setTimeout(() => {}, 1000)', context)
  await measure.prepare(session)
  runInContext('globalThis.first = setTimeout(() => {}, 1000)', context)
  // Starting again keeps the timers that were tracked during the warmup.
  const before = await measure.start(session, '')
  expect(before).toBe(1)
  runInContext('setTimeout(() => {}, 1000); setTimeout(() => {}, 1000); clearTimeout(first)', context)
  const after = await measure.stop(session, '')
  expect(after).toBe(2)
  expect(measure.isLeak(measure.compare(before, after))).toBe(true)
})
