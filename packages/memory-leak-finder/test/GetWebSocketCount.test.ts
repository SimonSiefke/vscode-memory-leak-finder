import { afterEach, beforeEach, expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { getWebSocketCount } from '../src/parts/GetWebSocketCount/GetWebSocketCount.ts'
import * as measure from '../src/parts/MeasureWebSocketCount/MeasureWebSocketCount.ts'

// Mimics the native brand check: the readyState getter throws for objects without WebSocket internals.
class FakeWebSocket {
  #readyState: number
  constructor(readyState: number) {
    this.#readyState = readyState
  }
  get readyState(): number {
    return this.#readyState
  }
}

const originalWebSocket = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket')

beforeEach(() => {
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: FakeWebSocket, writable: true })
})

afterEach(() => {
  if (originalWebSocket) {
    Object.defineProperty(globalThis, 'WebSocket', originalWebSocket)
  } else {
    // @ts-expect-error
    delete globalThis.WebSocket
  }
})

const createSession = (objects: unknown[], { failQuery = false, hasWebSocket = true } = {}) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    switch (method) {
      case 'Runtime.evaluate':
        if (!hasWebSocket) return { result: { result: { type: 'undefined' } } }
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

test('counts sockets that are not closed, skipping prototypes and overridden readyState getters', async () => {
  class CustomWebSocket extends FakeWebSocket {
    get readyState(): number {
      throw new Error('application getter must not run')
    }
  }
  const { session, invoke } = createSession([
    new FakeWebSocket(0),
    new FakeWebSocket(1),
    new FakeWebSocket(2),
    new FakeWebSocket(3),
    new CustomWebSocket(1),
    new CustomWebSocket(3),
    FakeWebSocket.prototype,
    CustomWebSocket.prototype,
    Object.create(FakeWebSocket.prototype),
  ])
  expect(await getWebSocketCount(session)).toBe(4)
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
  const group = invoke.mock.calls[0]![1].objectGroup
  expect(invoke.mock.calls.every(([, options]) => options.objectGroup === group)).toBe(true)
})

test('reports zero when the target has no global WebSocket', async () => {
  const { session, invoke } = createSession([], { hasWebSocket: false })
  expect(await getWebSocketCount(session)).toBe(0)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual(['Runtime.evaluate', 'Runtime.releaseObjectGroup'])
})

test('releases temporary heap references when querying fails', async () => {
  const { session, invoke } = createSession([], { failQuery: true })
  await expect(getWebSocketCount(session)).rejects.toThrow('query failed')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
})

test('reports zero and resolves the public measure name', async () => {
  const { session } = createSession([])
  expect(await getWebSocketCount(session)).toBe(0)
  expect(getMeasure({ Measures: { measure } }, 'web-socket-count')).toBe(measure)
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
