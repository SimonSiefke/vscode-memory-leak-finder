import { expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { getAdoptedStyleSheetCount } from '../src/parts/GetAdoptedStyleSheetCount/GetAdoptedStyleSheetCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureAdoptedStyleSheetCount/MeasureAdoptedStyleSheetCount.ts'
import * as TargetId from '../src/parts/TargetId/TargetId.ts'

const sheets = new WeakMap<object, unknown[]>()

const adoptedStyleSheets = {
  get(this: object): unknown[] {
    const value = sheets.get(this)
    if (!value) {
      throw new TypeError('Illegal invocation')
    }
    return value
  },
}

class FakeDocument {}
Object.defineProperty(FakeDocument.prototype, 'adoptedStyleSheets', adoptedStyleSheets)

class FakeShadowRoot {}
Object.defineProperty(FakeShadowRoot.prototype, 'adoptedStyleSheets', adoptedStyleSheets)

const create = <T extends object>(Constructor: new () => T, count: number): T => {
  const object = new Constructor()
  sheets.set(
    object,
    Array.from({ length: count }, () => ({})),
  )
  return object
}

const createSession = (document: object, shadowRoots: unknown[], failQuery = false) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    switch (method) {
      case 'Runtime.evaluate':
        return { result: { result: { type: 'object', objectId: 'prototype' } } }
      case 'Runtime.queryObjects':
        if (failQuery) throw new Error('query failed')
        return { result: { objects: { objectId: 'objects' } } }
      case 'Runtime.callFunctionOn': {
        const fn = new Function('Document', 'ShadowRoot', 'document', 'return (' + options.functionDeclaration + ')')(
          FakeDocument,
          FakeShadowRoot,
          document,
        )
        const count = Reflect.apply(fn, shadowRoots, [])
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

test('sums adopted style sheets of the document and all shadow roots without invoking overridden getters', async () => {
  class CustomShadowRoot extends FakeShadowRoot {
    get adoptedStyleSheets(): unknown[] {
      throw new Error('application getter must not run')
    }
  }
  const document = create(FakeDocument, 2)
  Object.defineProperty(document, 'adoptedStyleSheets', {
    get() {
      throw new Error('application getter must not run')
    },
  })
  const { session, invoke } = createSession(document, [
    create(FakeShadowRoot, 3),
    create(FakeShadowRoot, 0),
    create(CustomShadowRoot, 4),
    CustomShadowRoot.prototype,
    Object.create(FakeShadowRoot.prototype),
  ])
  expect(await getAdoptedStyleSheetCount(session)).toBe(9)
  expect(invoke.mock.calls[0]![1].expression).toBe('ShadowRoot.prototype')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
  const group = invoke.mock.calls[0]![1].objectGroup
  expect(invoke.mock.calls.every(([, options]) => options.objectGroup === group)).toBe(true)
})

test('releases temporary heap references when querying fails', async () => {
  const { session, invoke } = createSession(create(FakeDocument, 0), [], true)
  await expect(getAdoptedStyleSheetCount(session)).rejects.toThrow('query failed')
  expect(invoke.mock.calls.at(-1)?.[0]).toBe('Runtime.releaseObjectGroup')
})

test('reports zero and resolves the public measure name', async () => {
  const { session } = createSession(create(FakeDocument, 0), [])
  expect(await getAdoptedStyleSheetCount(session)).toBe(0)
  expect(getMeasure({ Measures: { measure } }, 'adopted-style-sheet-count')).toBe(measure)
  expect(measure.targets).toEqual([TargetId.Browser])
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})
