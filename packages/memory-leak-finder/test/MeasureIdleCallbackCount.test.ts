import { beforeEach, expect, jest, test } from '@jest/globals'

type Counts = { cancelled: number; completed: number; pending: number; requested: number }

const cleanup = jest.fn<(_session: unknown) => Promise<void>>()
const getCounts = jest.fn<(_session: unknown) => Promise<Counts>>()
const startTracking = jest.fn<(_session: unknown) => Promise<void>>()

jest.unstable_mockModule('../src/parts/IdleCallbackTracker/IdleCallbackTracker.ts', () => ({
  cleanup,
  getCounts,
  start: startTracking,
}))

const GetMeasure = await import('../src/parts/GetMeasure/GetMeasure.ts')
const Measures = await import('../src/parts/Measures/Measures.ts')
const MeasureIdleCallbackCount = await import('../src/parts/MeasureIdleCallbackCount/MeasureIdleCallbackCount.ts')

beforeEach(() => {
  jest.clearAllMocks()
})

test('measures idle callbacks that are still pending after a browser test', async () => {
  const session = {} as any
  getCounts.mockResolvedValueOnce({ cancelled: 1, completed: 3, pending: 2, requested: 6 })

  const args = MeasureIdleCallbackCount.create(session) as [any]
  const before = await MeasureIdleCallbackCount.start(...args)
  const after = await MeasureIdleCallbackCount.stop(...args)
  await MeasureIdleCallbackCount.releaseResources(...args)
  const result = MeasureIdleCallbackCount.compare(before, after)

  expect(MeasureIdleCallbackCount.id).toBe('idleCallbackCount')
  expect(MeasureIdleCallbackCount.targets).toEqual([1])
  expect(startTracking).toHaveBeenCalledWith(session)
  expect(cleanup).toHaveBeenCalledWith(session)
  expect(result).toEqual({ cancelled: 1, completed: 3, pending: 2, requested: 6 })
  expect(MeasureIdleCallbackCount.isLeak(result)).toBe(true)
  expect(MeasureIdleCallbackCount.summary(result)).toBe('Idle callbacks: 6 requested, 3 completed, 1 cancelled, 2 pending')
})

test('does not report a leak when every idle callback ran or was cancelled', () => {
  expect(MeasureIdleCallbackCount.isLeak({ cancelled: 1, completed: 4, pending: 0, requested: 5 })).toBe(false)
})

test('resolves the public kebab-case measure id', () => {
  expect(GetMeasure.getMeasure({ Measures }, 'idle-callback-count')).toBe(Measures.MeasureIdleCallbackCount)
})
