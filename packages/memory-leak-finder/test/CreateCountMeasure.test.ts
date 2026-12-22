import { expect, jest, test } from '@jest/globals'
import type { Session } from '../src/parts/Session/Session.ts'
import { createCountMeasure } from '../src/parts/CreateCountMeasure/CreateCountMeasure.ts'
import * as TargetId from '../src/parts/TargetId/TargetId.ts'

const createSession = () => {
  const invoke = jest.fn(async (..._args: readonly unknown[]) => ({}))
  return { invoke, session: { invoke } as unknown as Session }
}

test('counts before and after in the same object group', async () => {
  const { session } = createSession()
  const getCount = jest.fn(async (_session: Session, _objectGroup: string) => 1).mockResolvedValueOnce(3)
  const measure = createCountMeasure({ getCount, id: 'exampleCount', targets: [TargetId.Browser] })
  const args = measure.create(session)
  const before = await measure.start(...args)
  const after = await measure.stop(...args)
  expect({ after, before }).toEqual({ after: 1, before: 3 })
  expect(getCount.mock.calls).toEqual([[...args], [...args]])
  expect(measure).toMatchObject({ id: 'exampleCount', targets: [TargetId.Browser] })
})

test('uses a separate object group for each instance', () => {
  const { session } = createSession()
  const measure = createCountMeasure({ getCount: async () => 0, id: 'exampleCount', targets: [] })
  expect(measure.create(session)[1]).not.toBe(measure.create(session)[1])
})

test('releases its object group', async () => {
  const { invoke, session } = createSession()
  const measure = createCountMeasure({ getCount: async () => 0, id: 'exampleCount', targets: [] })
  const args = measure.create(session)
  await measure.releaseResources(...args)
  expect(invoke.mock.calls).toEqual([['Runtime.releaseObjectGroup', { objectGroup: args[1] }]])
})

test('reports a leak only when the count grew', () => {
  const measure = createCountMeasure({ getCount: async () => 0, id: 'exampleCount', targets: [] })
  expect(measure.isLeak(measure.compare(1, 2))).toBe(true)
  expect(measure.isLeak(measure.compare(2, 2))).toBe(false)
  expect(measure.isLeak(measure.compare(2, 1))).toBe(false)
})

test('does not release its object group when the connection is closed', async () => {
  const { invoke, session } = createSession()
  const measure = createCountMeasure({ getCount: async () => 0, id: 'exampleCount', targets: [] })
  await measure.releaseResources(...measure.create({ ...session, connectionClosed: () => true }))
  expect(invoke).not.toHaveBeenCalled()
})
