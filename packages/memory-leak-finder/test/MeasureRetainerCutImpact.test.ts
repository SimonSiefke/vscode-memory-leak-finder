import { expect, jest, test } from '@jest/globals'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const invoke = jest.fn()
const dispose = jest.fn()
const takeHeapSnapshot = jest.fn()
jest.unstable_mockModule('../src/parts/HeapSnapshot/HeapSnapshot.ts', () => ({ takeHeapSnapshot }))
jest.unstable_mockModule('../src/parts/LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts', () => ({
  launchHeapSnapshotWorker: async () => ({ [Symbol.asyncDispose]: dispose, invoke }),
}))

const measure = await import('../src/parts/MeasureRetainerCutImpact/MeasureRetainerCutImpact.ts')

const setup = () => {
  jest.clearAllMocks()
  const session: any = {
    isolate: 'a',
    invoke: jest.fn(async (method: string) => ({ result: method === 'Runtime.getIsolateId' ? { id: session.isolate } : {} })),
  }
  return measure.create(session)
}

test('captures two snapshots in the same isolate, disposes the worker and cleans up before compare', async () => {
  const args = setup()
  const [session, state] = args
  const report = { candidateCount: 2, cuts: [{ impact: { bytes: 100 } }] }
  invoke.mockImplementationOnce(async () => report)
  let directory = ''
  try {
    await measure.start(...args)
    directory = state.directory
    const result = await measure.stop(...args)
    expect(result).toEqual(report)
    expect(invoke).toHaveBeenCalledWith(
      'HeapSnapshot.compareRetainerCutImpact',
      join(directory, 'before.heapsnapshot'),
      join(directory, 'after.heapsnapshot'),
      process.env.RETAINER_CUT_TARGET || '',
    )
    expect(takeHeapSnapshot).toHaveBeenCalledTimes(2)
    expect(dispose).toHaveBeenCalledTimes(1)
  } finally {
    await measure.releaseResources(...args)
  }
  expect(session.invoke).toHaveBeenCalledWith('HeapProfiler.disable', {})
  expect(existsSync(directory)).toBe(false)
  expect(measure.compare({}, report)).toEqual(report)
  expect(measure.isLeak()).toBe(false)
})

test('refuses to compare unrelated IDs across isolates and removes partial snapshots', async () => {
  const args = setup()
  const [session, state] = args
  let directory = ''
  try {
    await measure.start(...args)
    directory = state.directory
    ;(session as any).isolate = 'b'
    await expect(measure.stop(...args)).rejects.toThrow('isolate changed')
  } finally {
    await measure.releaseResources(...args)
  }
  expect(invoke).not.toHaveBeenCalled()
  expect(existsSync(directory)).toBe(false)
})

test('cleans up if the initial snapshot fails before stop can run', async () => {
  const args = setup()
  const [session, state] = args
  let directory = ''
  takeHeapSnapshot.mockImplementationOnce(() => {
    directory = state.directory
    throw new Error('snapshot failed')
  })
  await expect(measure.start(...args)).rejects.toThrow('snapshot failed')
  expect(session.invoke).toHaveBeenCalledWith('HeapProfiler.disable', {})
  expect(directory).toBeTruthy()
  expect(existsSync(directory)).toBe(false)
  expect(state.directory).toBe('')
})
