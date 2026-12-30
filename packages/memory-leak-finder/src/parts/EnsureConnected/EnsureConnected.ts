import * as ConnectDevtools from '../ConnectDevtools/ConnectDevtools.ts'
import * as MemoryLeakFinderState from '../MemoryLeakFinderState/MemoryLeakFinderState.ts'
import * as PendingDevtoolsConnectionState from '../PendingDevtoolsConnectionState/PendingDevtoolsConnectionState.ts'

/** Opens a deferred connection, e.g. to a subprocess that only exists once the test is set up. */
export const ensureConnected = async (connectionId: number): Promise<MemoryLeakFinderState.MemoryLeakFinderState> => {
  const pending = PendingDevtoolsConnectionState.get(connectionId)
  if (pending && !MemoryLeakFinderState.get(connectionId)) {
    await ConnectDevtools.connectDevtools(
      pending.devtoolsWebSocketUrl,
      pending.electronWebSocketUrl,
      connectionId,
      pending.measureId,
      pending.attachedToPageTimeout,
      pending.measureNode,
      pending.inspectSharedProcess,
      pending.inspectExtensions,
      pending.inspectIntegratedBrowser,
      pending.inspectPtyHost,
      pending.inspectPtyHostPort,
      pending.inspectSharedProcessPort,
      pending.inspectExtensionsPort,
      pending.pid,
      pending.excludedTargetIds,
      pending.inspectExternalRuntime,
      pending.externalRuntimeInspectPort,
      pending.externalRuntimeName,
      pending.webSocketCompression,
    )
  }
  const state = MemoryLeakFinderState.get(connectionId)
  if (!state) {
    throw new Error('no measure found')
  }
  return state
}
