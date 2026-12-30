import * as EnsureConnected from '../EnsureConnected/EnsureConnected.ts'
import * as MemoryLeakFinderState from '../MemoryLeakFinderState/MemoryLeakFinderState.ts'
import * as WaitForCrash from '../WaitForCrash/WaitForCrash.ts'
import type { UnknownRecord } from '../Types/Types.ts'

const isRecord = (value: unknown): value is UnknownRecord => {
  return typeof value === 'object' && value !== null
}

const doStart = async (connectionId: number): Promise<unknown> => {
  const state = MemoryLeakFinderState.get(connectionId)
  if (!state) {
    throw new Error(`no measure found`)
  }
  const { measure, rpc } = state
  if (rpc && typeof rpc.connectionClosed === 'function' && rpc.connectionClosed()) {
    return { connectionClosed: true }
  }
  const result = await measure.start()
  return result
}

export const start = async (connectionId: number, electronTargetId?: string): Promise<unknown> => {
  // Only wait for a deferred connection, so that crashes are observed immediately otherwise.
  const state = MemoryLeakFinderState.get(connectionId) || (await EnsureConnected.ensureConnected(connectionId))
  const crashInfo = WaitForCrash.waitForCrash(electronTargetId || state.rpc.targetId || '', state.rpc)
  const resultPromise = doStart(connectionId)
  let intermediateResult
  try {
    intermediateResult = await Promise.race([crashInfo.promise, resultPromise])
    if (isRecord(intermediateResult) && intermediateResult.crashed) {
      await state.rpc.dispose()
      throw new Error('Application crashed: target crashed')
    }
  } finally {
    crashInfo.dispose()
  }
  if (isRecord(intermediateResult) && intermediateResult.connectionClosed) {
    return { connectionClosed: true }
  }
  MemoryLeakFinderState.update(connectionId, { before: intermediateResult })
  return intermediateResult
}
