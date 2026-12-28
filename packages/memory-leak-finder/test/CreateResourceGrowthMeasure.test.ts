import { expect, test } from '@jest/globals'
import { createContext, runInContext } from 'node:vm'
import { createResourceGrowthMeasure } from '../src/parts/CreateResourceGrowthMeasure/CreateResourceGrowthMeasure.ts'
import type { Session } from '../src/parts/Session/Session.ts'

test('warmup and measurement share hooks and release them on stop or cancellation', async () => {
  const context = createContext({})
  const session = {
    async invoke(_command: string, { expression }: { expression: string }) {
      const value = await runInContext(expression, context)
      return { result: { result: { type: typeof value, value } } }
    },
  } as unknown as Session
  const measure = createResourceGrowthMeasure('test', () => ({
    snapshot: () => ({ count: (globalThis as any).count }),
    dispose: () => {
      ;(globalThis as any).disposed = true
    },
  }))
  await measure.prepare(session)
  context.count = 2
  const before = await measure.start(session)
  context.count = 5
  const after = await measure.stop(session)
  expect(measure.compare(before, after)).toEqual([{ name: 'count', before: 2, after: 5, delta: 3 }])
  expect(context.disposed).toBe(true)
  context.disposed = false
  await measure.prepare(session)
  await measure.releaseResources(session)
  expect(context.disposed).toBe(true)
})
