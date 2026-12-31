import * as MemoryLeakFinderState from '../MemoryLeakFinderState/MemoryLeakFinderState.ts'
import * as PendingDevtoolsConnectionState from '../PendingDevtoolsConnectionState/PendingDevtoolsConnectionState.ts'

export const releaseResources = async (connectionId: number): Promise<void> => {
  const state = MemoryLeakFinderState.get(connectionId)
  if (!state && PendingDevtoolsConnectionState.get(connectionId)) {
    // The deferred connection was never opened, so there is nothing to release.
    return
  }
  if (!state) {
    throw new Error('no measure found')
  }
  if (!state.rpc.connectionClosed?.()) {
    await state.measure.releaseResources()
  }
}
