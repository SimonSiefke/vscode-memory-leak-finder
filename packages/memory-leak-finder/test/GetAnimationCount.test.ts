import { expect, test } from '@jest/globals'
import { runInNewContext } from 'node:vm'
import type { Session } from '../src/parts/Session/Session.ts'
import { getAnimationCount } from '../src/parts/GetAnimationCount/GetAnimationCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as TargetId from '../src/parts/TargetId/TargetId.ts'
import * as measure from '../src/parts/MeasureAnimationCount/MeasureAnimationCount.ts'

const createSession = (context: object) => {
  const calls: any[] = []
  const session = {
    async invoke(method: string, options: any) {
      calls.push([method, options])
      return { result: { result: { type: 'number', value: runInNewContext(options.expression, context) } } }
    },
  } as unknown as Session
  return { session, calls }
}

test.each([0, 4])('counts %s live animations by value', async (count) => {
  const { session, calls } = createSession({ document: { getAnimations: () => Array.from({ length: count }, () => ({})) } })
  expect(await getAnimationCount(session)).toBe(count)
  expect(calls).toHaveLength(1)
  expect(calls[0][0]).toBe('Runtime.evaluate')
  expect(calls[0][1].returnByValue).toBe(true)
})

test('reports zero when document or getAnimations is unavailable', async () => {
  expect(await getAnimationCount(createSession({}).session)).toBe(0)
  expect(await getAnimationCount(createSession({ document: null }).session)).toBe(0)
  expect(await getAnimationCount(createSession({ document: {} }).session)).toBe(0)
})

test('rejects invalid counts', async () => {
  const { session } = createSession({ document: { getAnimations: () => ({ length: -1 }) } })
  await expect(getAnimationCount(session)).rejects.toThrow('Invalid animation count')
})

test('resolves the public measure name and flags growth as a leak', () => {
  expect(getMeasure({ Measures: { measure } }, 'animation-count')).toBe(measure)
  expect(measure.id).toBe('animationCount')
  expect(measure.targets).toEqual([TargetId.Browser])
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
