import { afterAll, beforeEach, expect, jest, test } from '@jest/globals'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { RunTestsWithCallbackOptions } from '../src/parts/RunTestsOptions/RunTestsOptions.ts'
import * as TestWorkerEventType from '../src/parts/TestWorkerEventType/TestWorkerEventType.ts'

// Covers the order of operations of the flows that launch several apps or
// several memory workers for one scenario.

const resultsPath = await mkdtemp(join(tmpdir(), 'run-tests-flows-'))
const events: string[] = []
let launches = 0
let memoryWorkers = 0

const createRpc = (name: string) => ({
  dispose: async () => {
    events.push(`dispose ${name}`)
  },
  invoke: async (method: string, ...args: readonly unknown[]) => {
    events.push(`${name} ${method} ${args.join(' ')}`)
  },
  name,
  send() {},
})

const prepare = jest.fn(async (_options: any) => {
  launches++
  events.push(`launch ${launches}`)
  return {
    devtoolsWebSocketUrl: 'ws://devtools',
    functionTrackerRpc: undefined,
    initializationWorkerRpc: createRpc(`initialization ${launches}`),
    memoryRpc: createRpc(`memory ${launches}`),
    pid: 123,
    testWorkerRpc: createRpc(`test ${launches}`),
    videoRpc: undefined,
    webSocketUrl: 'ws://electron',
  }
})
const setup = jest.fn<(...args: any[]) => Promise<any>>()
const run = jest.fn<(...args: any[]) => Promise<any>>()
const compare = jest.fn(async (rpc: any, _connectionId: number, _context: any, path: string): Promise<any> => {
  events.push(`compare ${rpc.name} ${basename(path)}`)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify({ metrics: [{ name: 'cpu', unit: 'ms', value: launches * 10 }], owner: rpc.name }))
  return { isLeak: false, summary: '' }
})
const record =
  (name: string) =>
  async (rpc: any): Promise<any> => {
    events.push(`${name} ${rpc.name}`)
  }

jest.unstable_mockModule('../src/parts/MemoryLeakResultsPath/MemoryLeakResultsPath.ts', () => ({ memoryLeakResultsPath: resultsPath }))
jest.unstable_mockModule('../src/parts/PrepareTestsOrAttach/PrepareTestsOrAttach.ts', () => ({
  prepareTestsAndAttach: prepare,
  state: { promise: undefined },
}))
jest.unstable_mockModule('../src/parts/GetTestToRun/GetTestsToRun.ts', () => ({
  getTestsToRun: async () => [
    { absolutePath: '/test/src/base.ts', dirent: 'base.ts', relativeDirname: 'src', relativePath: 'src/base.ts' },
  ],
}))
jest.unstable_mockModule('../src/parts/GetPrettyError/GetPrettyError.ts', () => ({ getPrettyError: async (error: Error) => error.message }))
jest.unstable_mockModule('../src/parts/TestWorkerSetupTest/TestWorkerSetupTest.ts', () => ({ testWorkerSetupTest: setup }))
jest.unstable_mockModule('../src/parts/TestWorkerRunTests/TestWorkerRunTests.ts', () => ({ testWorkerRunTests: run }))
jest.unstable_mockModule('../src/parts/TestWorkerTeardownTest/TestWorkerTearDownTest.ts', () => ({
  testWorkerTearDownTest: record('teardown'),
}))
jest.unstable_mockModule('../src/parts/MemoryLeakWorker/MemoryLeakWorker.ts', () => ({
  startWorker: async () => {
    const rpc = createRpc(`attached ${++memoryWorkers}`)
    events.push(`attach ${memoryWorkers}`)
    return rpc
  },
}))
jest.unstable_mockModule('../src/parts/MemoryLeakFinder/MemoryLeakFinder.ts', () => ({
  compare,
  prepare: record('prepare'),
  releaseResources: record('release'),
  runCompletion: record('completion'),
  start: record('start'),
  stop: record('stop'),
}))

const { runTestsWithCallback } = await import('../src/parts/RunTestsWithCallback/RunTestsWithCallback.ts')

const callback = jest.fn(async (..._args: readonly any[]) => {})

const options: RunTestsWithCallbackOptions = {
  addDisposable: () => {},
  allowCopilotAuthInCi: false,
  arch: 'x64',
  buildVscodeMinified: false,
  callback,
  checkLeaks: true,
  clearDisposables: async () => {},
  clearExtensions: false,
  color: false,
  commit: '',
  compressVideo: false,
  continueValue: '',
  cwd: '/test-cwd',
  downloadUserDataZipFileToken: '',
  downloadUserDataZipFileUrl: '',
  enableExtensions: false,
  enableProxy: false,
  filterValue: '',
  getTimeStamp: () => 0,
  headlessMode: true,
  ide: 'vscode',
  ideVersion: '',
  insidersCommit: '',
  inspectExtensions: false,
  inspectExtensionsPort: 0,
  inspectIntegratedBrowser: false,
  inspectPtyHost: false,
  inspectPtyHostPort: 0,
  inspectSharedProcess: false,
  inspectSharedProcessPort: 0,
  isGithubActions: false,
  login: false,
  measure: '',
  measureAfter: false,
  measureNode: false,
  openDevtools: false,
  mockSourceMapSupport: false,
  pageObjectPath: '',
  platform: 'linux',
  recordVideo: false,
  restartBetween: false,
  root: '/test-root',
  runMode: 1,
  runNetworkTestsAnyway: false,
  runs: 1,
  runSkippedTestsAnyway: false,
  screencastQuality: 100,
  setupOnly: false,
  startupRuns: 1,
  timeoutBetween: 0,
  timeouts: false,
  trackFunctions: false,
  updateUrl: '',
  useProxyMock: false,
  vscodePath: '',
  vscodeVersion: '1.0.0',
  webSocketCompression: false,
}

const readResult = async (...path: readonly string[]) => JSON.parse(await readFile(join(resultsPath, ...path), 'utf8'))

beforeEach(() => {
  jest.clearAllMocks()
  events.length = 0
  launches = 0
  memoryWorkers = 0
  setup.mockReset().mockResolvedValue({ error: null, skipped: false, wasOriginallySkipped: false })
  run.mockReset().mockImplementation(async (rpc, _connectionId, _path, _forceRun, _runMode, _platform, runs, runCompletion) => {
    events.push(`run ${rpc.name} ${runs}`)
    await runCompletion?.()
  })
})

afterAll(async () => {
  await rm(resultsPath, { force: true, recursive: true })
})

const startupMeasure = 'linux-process-tree-resources-from-start'

test('startup runs relaunch the app for every sample and aggregate the results', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {})
  const result = await runTestsWithCallback({ ...options, enableProxy: true, measure: startupMeasure, runs: 3, startupRuns: 2 })
  log.mockRestore()
  expect(result).toMatchObject({ failed: 0, leaked: 0, passed: 1, skipped: 0, total: 1, type: 'success' })
  const sample = (index: number) => [
    `launch ${index}`,
    `initialization ${index} Launch.setProxyTestFolderName base`,
    `start memory ${index}`,
    `run test ${index} 3`,
    `completion memory ${index}`,
    `stop memory ${index}`,
    `compare memory ${index} base.startup-${index}.json`,
    `teardown test ${index}`,
    `dispose memory ${index}`,
    `dispose test ${index}`,
    `dispose initialization ${index}`,
  ]
  expect(events).toEqual([...sample(1), ...sample(2)])
  expect(compare.mock.calls.map((call) => call[2])).toEqual([
    { runs: 3, startupRun: 1, startupRuns: 2 },
    { runs: 3, startupRun: 2, startupRuns: 2 },
  ])
  const aggregate = await readResult(startupMeasure, 'base.json')
  expect(aggregate.linuxProcessTreeResourcesFromStart.metrics).toEqual([
    { count: 2, max: 20, mean: 15, median: 15, min: 10, name: 'cpu', unit: 'ms' },
  ])
})

test('a failing startup sample fails the scenario and disposes its app once', async () => {
  run.mockRejectedValueOnce(new Error('sample failed'))
  const result = await runTestsWithCallback({ ...options, measure: startupMeasure, startupRuns: 2 })
  expect(result).toMatchObject({ failed: 1, passed: 0, total: 1 })
  expect(events).toEqual(['launch 1', 'start memory 1', 'dispose memory 1', 'dispose test 1', 'dispose initialization 1'])
  expect(callback.mock.calls.at(-1)).toEqual(expect.arrayContaining(['src/base.ts', 'sample failed']))
})

const memoryCityOptions = { ...options, inspectExtensions: true, measure: 'memory-city', measureAfter: true, runs: 2 }

test('memory city captures the renderer and extension host around one shared run', async () => {
  const result = await runTestsWithCallback(memoryCityOptions)
  expect(result).toMatchObject({ failed: 0, leaked: 0, passed: 1 })
  expect(events).toEqual([
    'launch 1',
    'run test 1 2',
    'dispose memory 1',
    'attach 1',
    'attach 2',
    'start attached 2',
    'start attached 1',
    'run test 1 2',
    'completion attached 2',
    'completion attached 1',
    'stop attached 2',
    'stop attached 1',
    'compare attached 2 base.json.renderer.tmp',
    'compare attached 1 base.json.extension-host.tmp',
    'dispose attached 2',
    'teardown test 1',
    'dispose attached 1',
    'dispose test 1',
    'dispose initialization 1',
  ])
  expect(await readResult('memory-city', 'base.json')).toMatchObject({
    isLeak: false,
    memoryCity: { owners: { extensionHost: { owner: 'attached 1' }, renderer: { owner: 'attached 2' } } },
  })
  expect(existsSync(join(resultsPath, 'memory-city', 'base.json.renderer.tmp'))).toBe(false)
  expect(existsSync(join(resultsPath, 'memory-city', 'base.json.extension-host.tmp'))).toBe(false)
})

test('memory city disposes the renderer worker when the run fails', async () => {
  run.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('run failed'))
  const result = await runTestsWithCallback(memoryCityOptions)
  expect(result).toMatchObject({ failed: 1, passed: 0 })
  expect(events).toContain('dispose attached 2')
  expect(events).toContain('dispose attached 1')
  expect(compare).not.toHaveBeenCalled()
})

test('a leak is reported separately from passed scenarios', async () => {
  compare.mockResolvedValueOnce({ isLeak: true, summary: '' })
  const result = await runTestsWithCallback({ ...options, measure: 'array-count' })
  expect(result).toMatchObject({ failed: 0, leaked: 1, passed: 0, total: 1 })
  expect(events).toEqual([
    'launch 1',
    'prepare memory 1',
    'start memory 1',
    'run test 1 1',
    'completion memory 1',
    'stop memory 1',
    'teardown test 1',
    'dispose memory 1',
    'dispose test 1',
    'dispose initialization 1',
  ])
})

test.each([
  [{ measureNode: true }, 'node'],
  [{ inspectSharedProcess: true }, 'shared-process'],
  [{ inspectExtensions: true }, 'extension-host'],
  [{ inspectPtyHost: true }, 'pty-host'],
  [{ inspectIntegratedBrowser: false }, ''],
])('results for %j are written to %j', async (overrides, folder) => {
  await runTestsWithCallback({ ...options, ...overrides, measure: 'array-count' })
  expect(compare.mock.calls[0][3]).toBe(join(resultsPath, folder, 'array-count', 'base.json'))
})

test.each([
  [{ inspectProcess: 'vite.js' }, 'vite.js'],
  [{ inspectExtensions: true }, 'extension-host'],
  [{}, 'renderer'],
])('retired resource owners receive the process type for %j', async (overrides, processType) => {
  run.mockResolvedValue([{ id: 'a', run: 1 }])
  await runTestsWithCallback({ ...options, ...overrides, measure: 'retired-resource-owners' })
  expect(compare.mock.calls[0][2]).toEqual({ processType, retiredResources: [{ id: 'a', run: 1 }], runs: 1 })
})

test('the first launch is reported as initialization and does not count towards the test', async () => {
  const launch = prepare.getMockImplementation()!
  prepare.mockImplementationOnce(async (launchOptions) => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    return launch(launchOptions)
  })
  await runTestsWithCallback({ ...options, checkLeaks: false })
  expect(callback.mock.calls.map(([type]) => type)).toEqual([
    TestWorkerEventType.HandleInitializing,
    TestWorkerEventType.HandleInitialized,
    TestWorkerEventType.TestsStarting,
    TestWorkerEventType.TestRunning,
    TestWorkerEventType.TestPassed,
  ])
  const duration = callback.mock.calls.at(-1)![4]
  expect(duration).toBeLessThan(500)
})

test('no initialization is reported when there is nothing to download', async () => {
  await runTestsWithCallback({ ...options, checkLeaks: false, vscodePath: '/test/code' })
  expect(callback.mock.calls.map(([type]) => type)).toEqual([
    TestWorkerEventType.TestsStarting,
    TestWorkerEventType.TestRunning,
    TestWorkerEventType.TestPassed,
  ])
})
