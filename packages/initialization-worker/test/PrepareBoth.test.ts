import { expect, jest, test } from '@jest/globals'

const connectDevtools = jest.fn(
  async (_devtoolsWebSocketUrl: string, _attachedToPageTimeout: number, _measureId: string, _webSocketCompression: boolean) => ({
    dispose: async () => {},
    sessionId: 'session-id',
    targetId: 'target-id',
  }),
)

jest.unstable_mockModule('../src/parts/WaitForDebuggerListening/WaitForDebuggerListening.ts', () => {
  return {
    WaitForDebuggerListening: {},
    waitForDebuggerListening: async () => 'ws://electron-main',
  }
})

jest.unstable_mockModule('../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts', () => {
  return {
    waitForDevtoolsListening: async () => 'ws://devtools',
  }
})

jest.unstable_mockModule('../src/parts/DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts', () => {
  return {
    createConnection: async () => ({}),
  }
})

jest.unstable_mockModule('../src/parts/DebuggerCreateRpcConnection/DebuggerCreateRpcConnection.ts', () => {
  return {
    createRpc: () => ({
      dispose: async () => {},
    }),
  }
})

const connectElectron = jest.fn(async () => ({
  electronObjectId: 'electron-object',
  electronPid: 9876,
  monkeyPatchedElectronId: 'monkey-patched-electron',
}))

jest.unstable_mockModule('../src/parts/ConnectElectron/ConnectElectron.ts', () => {
  return {
    connectElectron,
  }
})

const collectLaunchDiagnostics = jest.fn(
  async (_options: unknown): Promise<string> => 'main process JavaScript stack:\n    at stuck (main.js:1:1)',
)

jest.unstable_mockModule('../src/parts/CollectLaunchDiagnostics/CollectLaunchDiagnostics.ts', () => {
  return {
    collectLaunchDiagnostics,
  }
})

jest.unstable_mockModule('../src/parts/ConnectDevtools/ConnectDevtools.ts', () => {
  return {
    connectDevtools,
  }
})

jest.unstable_mockModule('../src/parts/DevtoolsProtocol/DevtoolsProtocol.ts', () => {
  return {
    DevtoolsProtocolDebugger: {
      resume: async () => {},
    },
    DevtoolsProtocolRuntime: {
      callFunctionOn: async () => {},
      evaluate: async () => undefined,
    },
  }
})

const { prepareBoth } = await import('../src/parts/PrepareBoth/PrepareBoth.ts')

test('prepareBoth returns real electron process id from runtime evaluation', async () => {
  const result = await prepareBoth(
    '',
    true,
    1000,
    {
      on() {},
      start() {},
    } as any,
    '1.0.0',
    false,
    false,
    false,
    1,
    'cpuPerformanceCountersFromStart',
    1234,
  )

  expect(result.pid).toBe(9876)
  expect(connectDevtools).toHaveBeenCalledWith('ws://devtools', 1000, 'cpuPerformanceCountersFromStart', false)
})

test('prepareBoth logs the launch phase and diagnostics when a launch step fails', async () => {
  connectElectron.mockRejectedValueOnce(new Error('inspector closed'))
  const errors: string[] = []
  const consoleError = jest.spyOn(console, 'error').mockImplementation((message: unknown) => {
    errors.push(String(message))
  })
  try {
    await expect(
      prepareBoth('', true, 1000, { on() {}, start() {} } as any, '1.0.0', false, false, false, 1, 'measure', 1234),
    ).rejects.toThrow('inspector closed')
  } finally {
    consoleError.mockRestore()
  }
  expect(collectLaunchDiagnostics).toHaveBeenCalledWith(expect.objectContaining({ pid: 1234, platform: process.platform }))
  expect(errors).toEqual([
    '[PrepareBoth] launch of PID 1234 failed while preparing the paused main process: inspector closed\nmain process JavaScript stack:\n    at stuck (main.js:1:1)',
  ])
})
