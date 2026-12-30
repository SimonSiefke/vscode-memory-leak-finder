import { expect, jest, test } from '@jest/globals'

const invoke = jest.fn(async (..._args: readonly unknown[]) => undefined)
const rpc = { invoke }
jest.unstable_mockModule('@lvce-editor/rpc', () => ({
  NodeWorkerRpcParent: { create: async () => rpc },
}))
const { startWorker } = await import('../src/parts/MemoryLeakWorker/MemoryLeakWorker.ts')

test('subprocess worker preserves current target exclusions and appends deferred Bun options', async () => {
  await startWorker({
    attachedToPageTimeout: 3000,
    connectionId: 41,
    devtoolsWebSocketUrl: 'ws://browser',
    electronWebSocketUrl: 'ws://electron',
    excludedTargetIds: ['existing-target'],
    externalInspectPort: 9234,
    inspectExtensionsPort: 1003,
    inspectPtyHostPort: 1001,
    inspectSharedProcessPort: 1002,
    measureId: 'instance-count',
    measureNodeSubprocess: true,
    pid: 123,
    subprocessRuntime: 'bun',
    webSocketCompression: false,
  })
  expect(invoke).toHaveBeenCalledWith(
    'ConnectDevtools.connectDevtools',
    'ws://browser',
    'ws://electron',
    41,
    'instance-count',
    3000,
    true,
    false,
    false,
    false,
    false,
    1001,
    1002,
    1003,
    123,
    ['existing-target'],
    true,
    9234,
    'bun',
    false,
    true,
  )
})
