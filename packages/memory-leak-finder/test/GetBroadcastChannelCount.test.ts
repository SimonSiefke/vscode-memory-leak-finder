import { expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getBroadcastChannelCount } from '../src/parts/GetBroadcastChannelCount/GetBroadcastChannelCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureBroadcastChannelCount/MeasureBroadcastChannelCount.ts'

const createSession = (objects: unknown[], { failQuery = false, missing = false } = {}) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    switch (method) {
      case 'Runtime.evaluate':
        if (missing) {
          return { result: { result: { type: 'undefined' } } }
        }
        return { result: { result: { type: 'object', objectId: 'prototype' } } }
      case 'Runtime.queryObjects':
        if (failQuery) throw new Error('query failed')
        return { result: { objects: { objectId: 'objects' } } }
      case 'Runtime.callFunctionOn': {
        const count = Reflect.apply(new Function('return (' + options.functionDeclaration + ')')(), objects, [])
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

test('counts BroadcastChannel instances and skips prototypes and non-instances', async () => {
  class CustomChannel extends BroadcastChannel {
    get name(): string {
      throw new Error('application getter must not run')
    }
  }
  const channels = [new BroadcastChannel('a'), new BroadcastChannel('b'), new CustomChannel('c')]
  try {
    const { session, invoke } = createSession([
      ...channels,
      BroadcastChannel.prototype,
      CustomChannel.prototype,
      Object.create(BroadcastChannel.prototype),
    ])
    expect(await getBroadcastChannelCount(session)).toBe(3)
    expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
    const group = invoke.mock.calls[0]![1].objectGroup
    expect(invoke.mock.calls.every(([, options]) => options.objectGroup === group)).toBe(true)
  } finally {
    for (const channel of channels) {
      channel.close()
    }
  }
})

test('returns zero when BroadcastChannel is not defined and still releases the object group', async () => {
  const { session, invoke } = createSession([], { missing: true })
  expect(await getBroadcastChannelCount(session)).toBe(0)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual(['Runtime.evaluate', 'Runtime.releaseObjectGroup'])
})

test('releases temporary heap references when querying fails', async () => {
  const { session, invoke } = createSession([], { failQuery: true })
  await expect(getBroadcastChannelCount(session)).rejects.toThrow('query failed')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
})

test('reports zero and resolves the public measure name', async () => {
  const { session } = createSession([])
  expect(await getBroadcastChannelCount(session)).toBe(0)
  expect(getMeasure({ Measures: { measure } }, 'broadcast-channel-count')).toBe(measure)
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
