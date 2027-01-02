import { beforeEach, expect, jest, test } from '@jest/globals'
import { join } from 'node:path'
import type { RunTestsWithCallbackOptions } from '../src/parts/RunTestsOptions/RunTestsOptions.ts'

const events: string[] = []
let hangNextWorkerDispose = false

const rpc = {
  async dispose() {
    if (hangNextWorkerDispose) {
      hangNextWorkerDispose = false
      await new Promise(() => {})
    }
  },
  async invoke() {},
  send() {},
}

const memoryRpc = {
  async dispose() {
    events.push('memory-dispose')
  },
  async invoke() {},
  send() {},
}

const mockGetTestsToRun = jest.fn(async () => [
  {
    absolutePath: '/test-root/src/react-vite-simple-browser.ts',
    dirent: 'react-vite-simple-browser.ts',
    relativeDirname: 'src',
    relativePath: 'src/react-vite-simple-browser.ts',
  },
])
const mockPrepareTestsAndAttach = jest.fn(async () => ({
  devtoolsWebSocketUrl: 'ws://browser',
  functionTrackerRpc: rpc,
  initializationWorkerRpc: rpc,
  memoryRpc: rpc,
  pid: 123,
  testWorkerRpc: rpc,
  videoRpc: rpc,
  webSocketUrl: 'ws://electron',
}))
const mockGetBrowserPageTargetIds = jest.fn(async () => {
  events.push('snapshot-targets')
  return ['existing-target']
})
const mockSetupTest = jest.fn(async () => {
  events.push('setup-test')
  return {
    skipped: false,
    wasOriginallySkipped: false,
  }
})
const mockStartWorker = jest.fn(async (..._args: readonly unknown[]) => {
  events.push('start-memory-worker')
  return memoryRpc
})
const mockMemoryStart = jest.fn(async () => {
  events.push('measure-start')
})
const mockMemoryStop = jest.fn(async () => undefined)
const mockMemoryPrepare = jest.fn(async () => false)
const mockMemoryReleaseResources = jest.fn(async () => undefined)
const mockMemoryCompare = jest.fn(async (..._args: readonly unknown[]) => ({
  isLeak: false,
  summary: '',
}))

jest.unstable_mockModule('../src/parts/GetTestToRun/GetTestsToRun.ts', () => ({
  getTestsToRun: mockGetTestsToRun,
}))

jest.unstable_mockModule('../src/parts/PrepareTestsOrAttach/PrepareTestsOrAttach.ts', () => ({
  prepareTestsAndAttach: mockPrepareTestsAndAttach,
  state: {
    promise: undefined,
  },
}))

jest.unstable_mockModule('../src/parts/BrowserPageTargets/BrowserPageTargets.ts', () => ({
  getBrowserPageTargetIds: mockGetBrowserPageTargetIds,
}))

jest.unstable_mockModule('../src/parts/TestWorkerSetupTest/TestWorkerSetupTest.ts', () => ({
  testWorkerSetupTest: mockSetupTest,
}))

jest.unstable_mockModule('../src/parts/MemoryLeakWorker/MemoryLeakWorker.ts', () => ({
  startWorker: mockStartWorker,
}))

jest.unstable_mockModule('../src/parts/MemoryLeakFinder/MemoryLeakFinder.ts', () => ({
  compare: mockMemoryCompare,
  prepare: mockMemoryPrepare,
  releaseResources: mockMemoryReleaseResources,
  start: mockMemoryStart,
  stop: mockMemoryStop,
}))

const mockRunTests = jest.fn(async (..._args: readonly unknown[]) => undefined)

jest.unstable_mockModule('../src/parts/TestWorkerRunTests/TestWorkerRunTests.ts', () => ({
  testWorkerRunTests: mockRunTests,
}))

jest.unstable_mockModule('../src/parts/GetPrettyError/GetPrettyError.ts', () => ({
  getPrettyError: async (error: unknown) => String(error),
}))

jest.unstable_mockModule('../src/parts/TestWorkerTeardownTest/TestWorkerTearDownTest.ts', () => ({
  testWorkerTearDownTest: jest.fn(async () => undefined),
}))

jest.unstable_mockModule('../src/parts/VideoRecording/VideoRecording.ts', () => ({
  addChapter: jest.fn(async () => undefined),
  finalize: jest.fn(async () => undefined),
}))

const { runTestsWithCallback } = await import('../src/parts/RunTestsWithCallback/RunTestsWithCallback.ts')

beforeEach(() => {
  events.length = 0
  hangNextWorkerDispose = false
  jest.clearAllMocks()
  mockMemoryPrepare.mockReset().mockResolvedValue(false)
  mockMemoryReleaseResources.mockReset().mockResolvedValue(undefined)
  mockMemoryStop.mockReset().mockResolvedValue(undefined)
  mockRunTests.mockReset().mockResolvedValue(undefined)
})

const defaultOptions: RunTestsWithCallbackOptions = {
  addDisposable: () => {},
  allowCopilotAuthInCi: false,
  arch: 'x64',
  buildVscodeMinified: false,
  callback: async () => {},
  checkLeaks: true,
  clearDisposables: async () => {},
  clearExtensions: false,
  color: false,
  commit: 'abc123',
  compressVideo: false,
  continueValue: '',
  cwd: '/test-cwd',
  downloadUserDataZipFileToken: '',
  downloadUserDataZipFileUrl: '',
  enableExtensions: false,
  enableProxy: false,
  filterValue: 'react-vite-simple-browser',
  getTimeStamp: () => 0,
  headlessMode: true,
  ide: 'vscode',
  ideVersion: 'stable',
  insidersCommit: '',
  inspectExtensions: false,
  inspectExtensionsPort: 0,
  inspectIntegratedBrowser: true,
  inspectPtyHost: false,
  inspectPtyHostPort: 0,
  inspectSharedProcess: false,
  inspectSharedProcessPort: 0,
  isGithubActions: false,
  login: false,
  measure: 'named-function-count3',
  measureAfter: false,
  measureNode: false,
  openDevtools: false,
  mockSourceMapSupport: false,
  webSocketCompression: false,
  pageObjectPath: '',
  platform: 'linux',
  recordVideo: false,
  restartBetween: false,
  root: '/test-root',
  runMode: 1,
  runNetworkTestsAnyway: false,
  runs: 1,
  runSkippedTestsAnyway: true,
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
}

const runMeasurement = (overrides: Partial<RunTestsWithCallbackOptions> = {}) => runTestsWithCallback({ ...defaultOptions, ...overrides })

test.each(['renderer', 'integrated-browser', 'process'])(
  'promise tracking is prepared before the measured warmup for %s',
  async (target) => {
    mockPrepareTestsAndAttach.mockResolvedValueOnce({
      devtoolsWebSocketUrl: 'ws://browser',
      functionTrackerRpc: rpc,
      initializationWorkerRpc: rpc,
      memoryRpc,
      pid: 123,
      testWorkerRpc: rpc,
      videoRpc: rpc,
      webSocketUrl: 'ws://electron',
    })
    mockMemoryPrepare.mockImplementationOnce(async () => {
      events.push('prepare')
      return true
    })
    mockRunTests.mockImplementation(async (...args) => {
      events.push(`run:${args[6]}`)
    })
    mockMemoryStop.mockImplementationOnce(async () => {
      events.push('stop')
    })
    const result = await runMeasurement({
      inspectIntegratedBrowser: target === 'integrated-browser',
      inspectProcess: target === 'process' ? 'vite.js' : '',
      measure: 'promisesWithStackTrace',
      measureAfter: true,
      runs: 37,
    })

    expect(result).toMatchObject({ failed: 0, passed: 1 })
    const startup = target === 'renderer' ? [] : ['memory-dispose', ...(target === 'integrated-browser' ? ['snapshot-targets'] : [])]
    const attach = target === 'renderer' ? [] : ['run:2', 'start-memory-worker']
    expect(events).toEqual([...startup, 'setup-test', ...attach, 'prepare', 'run:2', 'measure-start', 'run:37', 'stop', 'memory-dispose'])
    expect(mockMemoryReleaseResources).not.toHaveBeenCalled()
  },
)

test.each(['prepare', 'warmup', 'start', 'run', 'stop'])('measurement resources are released when %s fails', async (phase) => {
  const error = new Error(`${phase} failed`)
  mockMemoryPrepare.mockResolvedValueOnce(true)
  if (phase === 'prepare') {
    mockMemoryPrepare.mockReset().mockRejectedValueOnce(error)
  } else if (phase === 'warmup') {
    mockRunTests.mockRejectedValueOnce(error)
  } else if (phase === 'start') {
    mockMemoryStart.mockRejectedValueOnce(error)
  } else if (phase === 'run') {
    mockRunTests.mockResolvedValueOnce(undefined).mockRejectedValueOnce(error)
  } else {
    mockMemoryStop.mockRejectedValueOnce(error)
  }
  const result = await runMeasurement({ inspectIntegratedBrowser: false, measureAfter: true })

  expect(result).toMatchObject({ failed: 1, passed: 0 })
  expect(mockMemoryCompare).not.toHaveBeenCalled()
  // stop already releases resources in its worker-side finally block.
  expect(mockMemoryReleaseResources).toHaveBeenCalledTimes(phase === 'stop' ? 0 : 1)
})

test('runTestsWithCallback - inspect integrated browser starts memory worker after setup', async () => {
  const result = await runMeasurement()

  expect(result.type).toBe('success')
  expect(events).toEqual(['snapshot-targets', 'setup-test', 'start-memory-worker', 'measure-start', 'memory-dispose'])
  expect(mockStartWorker.mock.calls).toEqual([
    [
      {
        attachedToPageTimeout: expect.any(Number),
        connectionId: expect.any(Number),
        devtoolsWebSocketUrl: 'ws://browser',
        electronWebSocketUrl: 'ws://electron',
        excludedTargetIds: ['existing-target'],
        inspectExtensions: false,
        inspectExtensionsPort: 0,
        inspectIntegratedBrowser: true,
        inspectProcess: '',
        inspectPtyHost: false,
        inspectPtyHostPort: 0,
        inspectSharedProcess: false,
        inspectSharedProcessPort: 0,
        measureId: 'named-function-count3',
        measureNode: false,
        pid: 123,
        testWorkerRpc: rpc,
        webSocketCompression: false,
      },
    ],
  ])
})

test('runTestsWithCallback - minimal reproduction result path uses scenario name', async () => {
  const previousMinimalReproduction = process.env.MINIMAL_REPRODUCTION
  process.env.MINIMAL_REPRODUCTION = 'headlessui-closebutton-link'
  mockGetTestsToRun.mockResolvedValueOnce([
    {
      absolutePath: '/test-root/src/minimal-reproduction.ts',
      dirent: 'minimal-reproduction.ts',
      relativeDirname: 'src',
      relativePath: 'src/minimal-reproduction.ts',
    },
  ])
  try {
    const result = await runTestsWithCallback({
      addDisposable: () => {},
      allowCopilotAuthInCi: false,
      arch: 'x64',
      buildVscodeMinified: false,
      callback: async () => {},
      checkLeaks: true,
      clearDisposables: async () => {},
      clearExtensions: false,
      color: false,
      commit: 'abc123',
      compressVideo: false,
      continueValue: '',
      cwd: '/test-cwd',
      downloadUserDataZipFileToken: '',
      downloadUserDataZipFileUrl: '',
      enableExtensions: false,
      enableProxy: false,
      filterValue: 'minimal-reproduction',
      getTimeStamp: () => 0,
      headlessMode: true,
      ide: 'vscode',
      ideVersion: 'stable',
      insidersCommit: '',
      inspectExtensions: false,
      inspectExtensionsPort: 0,
      inspectIntegratedBrowser: true,
      inspectPtyHost: false,
      inspectPtyHostPort: 0,
      inspectSharedProcess: false,
      inspectSharedProcessPort: 0,
      isGithubActions: false,
      login: false,
      measure: 'named-function-count3',
      measureAfter: false,
      measureNode: false,
      openDevtools: false,
      mockSourceMapSupport: false,
      webSocketCompression: false,
      pageObjectPath: '',
      platform: 'linux',
      recordVideo: false,
      restartBetween: false,
      root: '/test-root',
      runMode: 1,
      runNetworkTestsAnyway: false,
      runs: 1,
      runSkippedTestsAnyway: true,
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
    })

    expect(result.type).toBe('success')
    expect(mockMemoryCompare).toHaveBeenCalledWith(
      memoryRpc,
      expect.any(Number),
      { runs: 1 },
      expect.stringContaining(
        join('integrated-browser', 'named-function-count3', 'minimal-reproductions', 'headlessui-closebutton-link.json'),
      ),
    )
  } finally {
    if (typeof previousMinimalReproduction === 'string') {
      process.env.MINIMAL_REPRODUCTION = previousMinimalReproduction
    } else {
      delete process.env.MINIMAL_REPRODUCTION
    }
  }
})

test('runTestsWithCallback - inspect process starts memory worker after setup', async () => {
  const result = await runTestsWithCallback({
    addDisposable: () => {},
    allowCopilotAuthInCi: false,
    arch: 'x64',
    buildVscodeMinified: false,
    callback: async () => {},
    checkLeaks: true,
    clearDisposables: async () => {},
    clearExtensions: false,
    color: false,
    commit: 'abc123',
    compressVideo: false,
    continueValue: '',
    cwd: '/test-cwd',
    downloadUserDataZipFileToken: '',
    downloadUserDataZipFileUrl: '',
    enableExtensions: false,
    enableProxy: false,
    filterValue: 'react-vite-simple-browser',
    getTimeStamp: () => 0,
    headlessMode: true,
    ide: 'vscode',
    ideVersion: 'stable',
    insidersCommit: '',
    inspectExtensions: false,
    inspectExtensionsPort: 0,
    inspectIntegratedBrowser: false,
    inspectProcess: 'vite.js',
    inspectPtyHost: false,
    inspectPtyHostPort: 0,
    inspectSharedProcess: false,
    inspectSharedProcessPort: 0,
    isGithubActions: false,
    login: false,
    measure: 'named-function-count3',
    measureAfter: false,
    measureNode: false,
    openDevtools: false,
    mockSourceMapSupport: false,
    webSocketCompression: false,
    pageObjectPath: '',
    platform: 'linux',
    recordVideo: false,
    restartBetween: false,
    root: '/test-root',
    runMode: 1,
    runNetworkTestsAnyway: false,
    runs: 1,
    runSkippedTestsAnyway: true,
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
  })

  expect(result.type).toBe('success')
  expect(events).toEqual(['setup-test', 'start-memory-worker', 'measure-start', 'memory-dispose'])
  expect(mockGetBrowserPageTargetIds).not.toHaveBeenCalled()
  expect(mockStartWorker.mock.calls).toEqual([
    [
      {
        attachedToPageTimeout: expect.any(Number),
        connectionId: expect.any(Number),
        devtoolsWebSocketUrl: 'ws://browser',
        electronWebSocketUrl: 'ws://electron',
        excludedTargetIds: [],
        inspectExtensions: false,
        inspectExtensionsPort: 0,
        inspectIntegratedBrowser: false,
        inspectProcess: 'vite.js',
        inspectPtyHost: false,
        inspectPtyHostPort: 0,
        inspectSharedProcess: false,
        inspectSharedProcessPort: 0,
        measureId: 'named-function-count3',
        measureNode: false,
        pid: 123,
        testWorkerRpc: rpc,
        webSocketCompression: false,
      },
    ],
  ])
  expect(mockMemoryCompare).toHaveBeenCalledWith(
    memoryRpc,
    expect.any(Number),
    { runs: 1 },
    expect.stringContaining(join('process', 'vite.js', 'named-function-count3', 'react-vite-simple-browser.json')),
  )
})

test('runTestsWithCallback - restart between tests does not hang when a worker fails to dispose', async () => {
  jest.useFakeTimers()
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  mockGetTestsToRun.mockResolvedValueOnce([
    {
      absolutePath: '/test-root/src/first.ts',
      dirent: 'first.ts',
      relativeDirname: 'src',
      relativePath: 'src/first.ts',
    },
    {
      absolutePath: '/test-root/src/second.ts',
      dirent: 'second.ts',
      relativeDirname: 'src',
      relativePath: 'src/second.ts',
    },
  ])
  hangNextWorkerDispose = true

  try {
    const runPromise = runTestsWithCallback({
      addDisposable: () => {},
      allowCopilotAuthInCi: false,
      arch: 'x64',
      buildVscodeMinified: false,
      callback: async () => {},
      checkLeaks: false,
      clearDisposables: async () => {},
      clearExtensions: false,
      color: false,
      commit: 'abc123',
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
      ideVersion: 'stable',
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
      webSocketCompression: false,
      pageObjectPath: '',
      platform: 'linux',
      recordVideo: false,
      restartBetween: true,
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
    })
    const completedBeforeWatchdog = Promise.race([
      runPromise.then(() => true),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), 10_001)),
    ])

    await jest.advanceTimersByTimeAsync(10_001)

    expect(await completedBeforeWatchdog).toBe(true)
    expect((await runPromise).type).toBe('success')
    expect(mockPrepareTestsAndAttach).toHaveBeenCalledTimes(2)
    expect(warn).toHaveBeenCalledWith('Timed out disposing function tracker worker after 10000ms')
  } finally {
    warn.mockRestore()
    jest.useRealTimers()
  }
})
