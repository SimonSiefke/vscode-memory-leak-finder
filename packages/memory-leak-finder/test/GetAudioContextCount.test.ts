import { expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getAudioContextCount } from '../src/parts/GetAudioContextCount/GetAudioContextCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureAudioContextCount/MeasureAudioContextCount.ts'
import * as TargetId from '../src/parts/TargetId/TargetId.ts'

const stateSlot = new WeakMap<object, string>()

class FakeBaseAudioContext {
  constructor(state: string) {
    stateSlot.set(this, state)
  }
  get state(): string {
    if (!stateSlot.has(this)) {
      throw new TypeError('Illegal invocation')
    }
    return stateSlot.get(this)!
  }
}

class FakeAudioContext extends FakeBaseAudioContext {
  override get state(): string {
    throw new Error('application getter must not run')
  }
}

const createSession = (objects: unknown[], { failQuery = false, missing = false } = {}) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    switch (method) {
      case 'Runtime.evaluate':
        if (missing) return { result: { result: { type: 'undefined' } } }
        return { result: { result: { type: 'object', objectId: 'prototype' } } }
      case 'Runtime.queryObjects':
        if (failQuery) throw new Error('query failed')
        return { result: { objects: { objectId: 'objects' } } }
      case 'Runtime.callFunctionOn': {
        const fn = new Function('BaseAudioContext', 'return (' + options.functionDeclaration + ')')(FakeBaseAudioContext)
        const count = Reflect.apply(fn, objects, [])
        return { result: { result: { type: 'number', value: count } } }
      }
      case 'Runtime.releaseObjectGroup':
        return { result: {} }
      default:
        throw new Error(method)
    }
  })
  return { session: { invoke } as unknown as Session, invoke }
}

test('counts audio contexts that are not closed without invoking overridden state accessors', async () => {
  const { session, invoke } = createSession([
    new FakeBaseAudioContext('running'),
    new FakeBaseAudioContext('suspended'),
    new FakeBaseAudioContext('closed'),
    new FakeAudioContext('running'),
    new FakeAudioContext('closed'),
    FakeAudioContext.prototype,
    FakeBaseAudioContext.prototype,
    Object.create(FakeBaseAudioContext.prototype),
  ])
  expect(await getAudioContextCount(session)).toBe(3)
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
  const group = invoke.mock.calls[0]![1].objectGroup
  expect(invoke.mock.calls.every(([, options]) => options.objectGroup === group)).toBe(true)
})

test('reports zero when BaseAudioContext is not available', async () => {
  const { session, invoke } = createSession([], { missing: true })
  expect(await getAudioContextCount(session)).toBe(0)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual(['Runtime.evaluate', 'Runtime.releaseObjectGroup'])
})

test('releases temporary heap references when querying fails', async () => {
  const { session, invoke } = createSession([], { failQuery: true })
  await expect(getAudioContextCount(session)).rejects.toThrow('query failed')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
})

test('reports zero and resolves the public measure name', async () => {
  const { session } = createSession([])
  expect(await getAudioContextCount(session)).toBe(0)
  expect(getMeasure({ Measures: { measure } }, 'audio-context-count')).toBe(measure)
  expect(measure.targets).toEqual([TargetId.Browser])
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
