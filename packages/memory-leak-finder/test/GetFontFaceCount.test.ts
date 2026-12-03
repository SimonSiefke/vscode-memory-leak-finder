import { afterEach, expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getFontFaceCount } from '../src/parts/GetFontFaceCount/GetFontFaceCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureFontFaceCount/MeasureFontFaceCount.ts'

class FakeFontFace {
  readonly #family: string

  constructor(family: string) {
    this.#family = family
  }

  get family(): string {
    return this.#family
  }
}

afterEach(() => {
  delete (globalThis as any).FontFace
})

const createSession = (objects: unknown[], { failQuery = false, fontFaceDefined = true } = {}) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    switch (method) {
      case 'Runtime.evaluate':
        if (!fontFaceDefined) {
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

test('counts live FontFace instances, including subclasses, but not prototypes', async () => {
  ;(globalThis as any).FontFace = FakeFontFace
  class CustomFontFace extends FakeFontFace {
    override get family(): string {
      throw new Error('application getter must not run')
    }
  }
  const { session, invoke } = createSession([
    new FakeFontFace('a'),
    new FakeFontFace('b'),
    new CustomFontFace('c'),
    CustomFontFace.prototype,
    Object.create(FakeFontFace.prototype),
  ])
  expect(await getFontFaceCount(session)).toBe(3)
  expect(invoke.mock.calls[0]![1].expression).toContain(`typeof FontFace === 'function'`)
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
  const group = invoke.mock.calls[0]![1].objectGroup
  expect(invoke.mock.calls.every(([, options]) => options.objectGroup === group)).toBe(true)
})

test('reports zero when FontFace is not defined in the realm', async () => {
  const { session, invoke } = createSession([], { fontFaceDefined: false })
  expect(await getFontFaceCount(session)).toBe(0)
  expect(invoke.mock.calls.map(([method]) => method)).toEqual(['Runtime.evaluate', 'Runtime.releaseObjectGroup'])
})

test('releases temporary heap references when querying fails', async () => {
  const { session, invoke } = createSession([], { failQuery: true })
  await expect(getFontFaceCount(session)).rejects.toThrow('query failed')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
})

test('reports zero and resolves the public measure name', async () => {
  ;(globalThis as any).FontFace = FakeFontFace
  const { session } = createSession([])
  expect(await getFontFaceCount(session)).toBe(0)
  expect(getMeasure({ Measures: { measure } }, 'font-face-count')).toBe(measure)
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
