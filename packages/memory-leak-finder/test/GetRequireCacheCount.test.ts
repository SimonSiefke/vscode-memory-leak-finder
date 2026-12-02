import { expect, jest, test } from '@jest/globals'
import { createContext, runInContext } from 'node:vm'
import type { Session } from '../src/parts/Session/Session.ts'
import { expression, getRequireCacheCount } from '../src/parts/GetRequireCacheCount/GetRequireCacheCount.ts'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as measure from '../src/parts/MeasureRequireCacheCount/MeasureRequireCacheCount.ts'

const evaluateIn = (sandbox: Record<string, unknown>): unknown => {
  return runInContext(expression, createContext(sandbox))
}

const createSession = (sandbox: Record<string, unknown>) => {
  const invoke = jest.fn(async (method: string, options: any): Promise<any> => {
    if (method !== 'Runtime.evaluate') {
      throw new Error(method)
    }
    const value = evaluateIn(sandbox)
    return { result: { result: { type: typeof value, value } } }
  })
  return { session: { invoke } as unknown as Session, invoke }
}

const cacheOf = (size: number) => {
  const cache: Record<string, unknown> = Object.create(null)
  for (let i = 0; i < size; i++) {
    cache[`/module-${i}.js`] = {}
  }
  return cache
}

test('reads Module._cache through process.getBuiltinModule', async () => {
  const { session, invoke } = createSession({
    process: { getBuiltinModule: (name: string) => (name === 'module' ? { _cache: cacheOf(4) } : undefined) },
  })
  expect(await getRequireCacheCount(session)).toBe(4)
  expect(invoke).toHaveBeenCalledWith('Runtime.evaluate', expect.objectContaining({ includeCommandLineAPI: true, returnByValue: true }))
})

test('falls back to process.mainModule and then to the command line API require', () => {
  const mainModule = { constructor: { _cache: cacheOf(3) } }
  expect(evaluateIn({ process: { getBuiltinModule: () => undefined, mainModule } })).toBe(3)
  const require = Object.assign(() => ({}), { cache: cacheOf(2) })
  expect(evaluateIn({ process: {}, require })).toBe(2)
  const requireWithoutCache = (name: string) => (name === 'module' ? { _cache: cacheOf(5) } : undefined)
  expect(evaluateIn({ require: requireWithoutCache })).toBe(5)
})

test('reports zero when the module cache is unreachable', async () => {
  const throwing = () => {
    throw new Error('unavailable')
  }
  expect(evaluateIn({})).toBe(0)
  expect(evaluateIn({ process: { getBuiltinModule: throwing }, require: throwing })).toBe(0)
  const { session } = createSession({})
  expect(await getRequireCacheCount(session)).toBe(0)
})

test('counts the real CommonJS cache of a Node.js realm', () => {
  const actual = runInContext(expression, createContext({ process }))
  expect(actual).toBe(Object.keys((process as any).getBuiltinModule('module')._cache).length)
})

test('resolves the public measure name and flags growth as a leak', () => {
  expect(getMeasure({ Measures: { measure } }, 'require-cache-count')).toBe(measure)
  expect(measure.targets).toEqual([2])
  expect(measure.isLeak(measure.compare(10, 12))).toBe(true)
  expect(measure.isLeak(measure.compare(12, 12))).toBe(false)
})
