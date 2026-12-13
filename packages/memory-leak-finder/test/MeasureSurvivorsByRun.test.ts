import { expect, jest, test } from '@jest/globals'
import { existsSync } from 'node:fs'

const invoke = jest.fn()
const dispose = jest.fn()
const takeHeapSnapshot = jest.fn()
jest.unstable_mockModule('../src/parts/HeapSnapshot/HeapSnapshot.ts', () => ({ takeHeapSnapshot }))
jest.unstable_mockModule('../src/parts/LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts', () => ({
  launchHeapSnapshotWorker: async () => ({ [Symbol.asyncDispose]: dispose, invoke }),
}))

const measure = await import('../src/parts/MeasureSurvivorsByRun/MeasureSurvivorsByRun.ts')

const setup = () => {
  jest.clearAllMocks()
  const session: any = {
    isolate: 'a',
    invoke: jest.fn(async (method: string) => ({ result: method === 'Runtime.getIsolateId' ? { id: session.isolate } : {} })),
    on: jest.fn(),
    off: jest.fn(),
  }
  return measure.create(session)
}

test('collects baseline, run 1, every fourth run after it, and an off-cycle final checkpoint', async () => {
  const args = setup()
  const [, state] = args
  try {
    await measure.start(...args)
    for (let i = 0; i < 10; i++) await measure.runCompletion(...args)
    await measure.stop(...args)
    expect(takeHeapSnapshot).toHaveBeenCalledTimes(5)
    expect(invoke).toHaveBeenLastCalledWith(
      'HeapSnapshot.finishSurvivorsByRun',
      expect.any(String),
      [0, 1, 5, 9, 10],
      state.scripts.scriptMap,
    )
    expect(measure.isLeak()).toBe(false)
  } finally {
    await measure.releaseResources(...args)
  }
})

test('starts a new baseline on isolate changes without double-counting the final run', async () => {
  const args = setup()
  const [session] = args
  try {
    await measure.start(...args)
    await measure.runCompletion(...args)
    ;(session as any).isolate = 'b'
    await measure.runCompletion(...args)
    await measure.runCompletion(...args)
    await measure.stop(...args)
    expect(takeHeapSnapshot).toHaveBeenCalledTimes(4)
    expect(invoke).toHaveBeenLastCalledWith('HeapSnapshot.finishSurvivorsByRun', expect.any(String), [2, 3], expect.anything())
    expect(invoke).toHaveBeenNthCalledWith(2, 'HeapSnapshot.recordSurvivorCheckpoint', expect.any(String), 0)
  } finally {
    await measure.releaseResources(...args)
  }
})

test('releases the worker, temporary directory and script listener even after failure', async () => {
  const args = setup()
  const [session, state] = args
  takeHeapSnapshot.mockImplementationOnce(async () => {
    throw new Error('test failure')
  })
  let directory = ''
  try {
    await expect(measure.start(...args)).rejects.toThrow('test failure')
    directory = state.directory
    expect(existsSync(directory)).toBe(true)
  } finally {
    await measure.releaseResources(...args)
  }
  await measure.releaseResources(...args)
  expect(existsSync(directory)).toBe(false)
  expect(dispose).toHaveBeenCalledTimes(1)
  expect(session.off).toHaveBeenCalledWith('Debugger.scriptParsed', expect.any(Function))
})
