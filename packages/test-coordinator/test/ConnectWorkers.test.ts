import { beforeEach, expect, jest, test } from '@jest/globals'

const events: string[] = []
const memoryDispose = jest.fn(async () => undefined)
const memoryRpc = { dispose: memoryDispose }
const testWorkerRpc = { name: 'test-worker' }

let resolveTestWorker: (value: unknown) => void = () => {}
let rejectTestWorker: (error: Error) => void = () => {}

const launchTestWorker = jest.fn(() => {
  events.push('test-worker:start')
  return new Promise((resolve, reject) => {
    resolveTestWorker = (value) => {
      events.push('test-worker:ready')
      resolve(value)
    }
    rejectTestWorker = reject
  })
})

const startWorker = jest.fn(async () => {
  events.push('memory-worker:start')
  return memoryRpc
})

jest.unstable_mockModule('../src/parts/LaunchTestWorker/LaunchTestWorker.ts', () => ({
  launchTestWorker,
}))

jest.unstable_mockModule('../src/parts/MemoryLeakWorker/MemoryLeakWorker.ts', () => ({
  startWorker,
}))

jest.unstable_mockModule('../src/parts/VideoRecording/VideoRecording.ts', () => ({
  start: jest.fn(),
}))

const { connectWorkers } = await import('../src/parts/ConnectWorkers/ConnectWorkers.ts')

interface Inspect {
  readonly inspectExtensions?: boolean
  readonly inspectIntegratedBrowser?: boolean
  readonly inspectProcess?: string
  readonly inspectPtyHost?: boolean
  readonly inspectSharedProcess?: boolean
}

const connect = ({
  inspectExtensions = false,
  inspectIntegratedBrowser = false,
  inspectProcess = '',
  inspectPtyHost = false,
  inspectSharedProcess = false,
}: Inspect = {}) =>
  connectWorkers(
    'linux',
    'x64',
    false,
    false,
    0,
    1,
    'ws://devtools',
    'ws://electron',
    'electron-object',
    1000,
    'event-listener-count',
    1000,
    '/page-object',
    {},
    123,
    true,
    {},
    0,
    false,
    inspectSharedProcess,
    inspectExtensions,
    inspectIntegratedBrowser,
    inspectProcess,
    inspectPtyHost,
    false,
    0,
    0,
    0,
    false,
    false,
  )

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve))
}

beforeEach(() => {
  events.length = 0
  launchTestWorker.mockClear()
  startWorker.mockClear()
  memoryDispose.mockClear()
})

test('connectWorkers starts the memory worker while the test worker is still starting', async () => {
  const promise = connect()
  await flush()
  expect(events).toEqual(['test-worker:start', 'memory-worker:start'])
  resolveTestWorker(testWorkerRpc)
  const result = await promise
  expect(result.memoryRpc).toBe(memoryRpc)
  expect(result.testWorkerRpc).toBe(testWorkerRpc)
  expect(startWorker).toHaveBeenCalledTimes(1)
})

test.each([{ inspectExtensions: true }, { inspectPtyHost: true }, { inspectSharedProcess: true }])(
  'connectWorkers starts the memory worker after the test worker for %o',
  async (inspect) => {
    const promise = connect(inspect)
    await flush()
    expect(events).toEqual(['test-worker:start'])
    resolveTestWorker(testWorkerRpc)
    const result = await promise
    expect(events).toEqual(['test-worker:start', 'test-worker:ready', 'memory-worker:start'])
    expect(result.memoryRpc).toBe(memoryRpc)
  },
)

test('connectWorkers does not start a memory worker for integrated browser or process measures', async () => {
  const promise = connect({ inspectProcess: 'some-process' })
  await flush()
  resolveTestWorker(testWorkerRpc)
  const result = await promise
  expect(startWorker).not.toHaveBeenCalled()
  expect(result.memoryRpc).not.toBe(memoryRpc)
})

test('connectWorkers disposes the early memory worker when the test worker fails', async () => {
  const promise = connect()
  await flush()
  rejectTestWorker(new Error('test worker failed'))
  await expect(promise).rejects.toThrow('test worker failed')
  expect(memoryDispose).toHaveBeenCalledTimes(1)
})
