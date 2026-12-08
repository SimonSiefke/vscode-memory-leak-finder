import type { Dynamic } from '../Types/Types.ts'
import type { Session } from '../Session/Session.ts'
import {
  compareInV8SpecificMeasuresWorker,
  createLazyV8SpecificMeasuresWorker,
  getV8SpecificMeasureSummary,
  type V8SpecificMeasuresWorker,
} from '../LaunchV8SpecificMeasuresWorker/LaunchV8SpecificMeasuresWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { DevtoolsProtocolErrorCodes, DevtoolsProtocolHeapProfiler, DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

interface SampledAllocationChurnState {
  enabled: boolean
  sampling: boolean
  supported: boolean
  unsupportedReason: string
  readonly worker: V8SpecificMeasuresWorker
}

export const SamplingInterval = 32 * 1024

// The self-check allocates about 4 MiB of short-lived objects. Runtimes that silently ignore the
// includeObjectsCollectedBy* flags drop those samples on garbage collection and report far less.
export const MinSelfCheckBytes = 1024 * 1024

export const SelfCheckExpression = `(() => {
  let count = 0
  for (let round = 0; round < 32; round++) {
    const items = []
    for (let index = 0; index < 2000; index++) {
      items.push({ round, index, text: 'x' + index })
    }
    count += items.length
  }
  return count
})()`

const NotStartedMessage = 'sampling heap profiler was not started'

export const id = MeasureId.SampledAllocationChurn

export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

const getSamplingOptions = () => {
  return {
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
    samplingInterval: SamplingInterval,
  }
}

const isMethodNotFoundError = (error: Dynamic): boolean => {
  return error?.code === DevtoolsProtocolErrorCodes.E_DEVTOOLS_METHOD_NOT_FOUND
}

const isNotStartedError = (error: Dynamic): boolean => {
  return (
    error?.code === DevtoolsProtocolErrorCodes.E_DEVTOOLS_INTERNAL_ERROR &&
    typeof error?.message === 'string' &&
    error.message.includes(NotStartedMessage)
  )
}

const isUnavailableError = (error: Dynamic): boolean => {
  return isMethodNotFoundError(error) || isNotStartedError(error)
}

const getErrorMessage = (error: Dynamic): string => {
  return typeof error?.message === 'string' ? error.message : String(error)
}

const setUnsupported = (state: SampledAllocationChurnState, reason: string): void => {
  state.supported = false
  state.unsupportedReason = reason
}

const getEmptySummary = (state: SampledAllocationChurnState): Promise<Dynamic> => {
  return state.worker.invoke(
    'SampledAllocationChurn.getSampledAllocationChurnSummary',
    null,
    SamplingInterval,
    state.supported,
    state.unsupportedReason,
  )
}

const startSampling = async (session: Session, state: SampledAllocationChurnState): Promise<void> => {
  await DevtoolsProtocolHeapProfiler.startSampling(session, getSamplingOptions())
  state.sampling = true
}

const stopSampling = async (session: Session, state: SampledAllocationChurnState): Promise<void> => {
  if (!state.sampling) {
    return
  }
  state.sampling = false
  try {
    await DevtoolsProtocolHeapProfiler.stopSampling(session)
  } catch (error) {
    if (!isUnavailableError(error)) {
      throw error
    }
  }
}

const getProfile = async (session: Session): Promise<Dynamic> => {
  const result = await DevtoolsProtocolHeapProfiler.getSamplingProfile(session)
  return result?.profile
}

const runSelfCheck = async (session: Session, state: SampledAllocationChurnState): Promise<number> => {
  await startSampling(session, state)
  try {
    await DevtoolsProtocolRuntime.evaluate(session, {
      expression: SelfCheckExpression,
      returnByValue: true,
    })
    await DevtoolsProtocolHeapProfiler.collectGarbage(session)
    const profile = await getProfile(session)
    return await state.worker.invoke('SampledAllocationChurn.getSampledProfileBytes', profile)
  } finally {
    await stopSampling(session, state)
  }
}

export const create = (session: Session) => {
  const state: SampledAllocationChurnState = {
    enabled: false,
    sampling: false,
    supported: true,
    unsupportedReason: '',
    worker: createLazyV8SpecificMeasuresWorker(),
  }
  return [session, state]
}

export const start = async (session: Session, state: SampledAllocationChurnState) => {
  try {
    await DevtoolsProtocolHeapProfiler.enable(session)
    state.enabled = true
    const selfCheckBytes = await runSelfCheck(session, state)
    if (selfCheckBytes < MinSelfCheckBytes) {
      setUnsupported(
        state,
        `HeapProfiler sampling did not retain collected objects: the self-check sampled ${Math.round(selfCheckBytes)} bytes, expected at least ${MinSelfCheckBytes}`,
      )
      return await getEmptySummary(state)
    }
    await startSampling(session, state)
    return await getEmptySummary(state)
  } catch (error) {
    if (!isUnavailableError(error)) {
      throw error
    }
    await stopSampling(session, state)
    setUnsupported(state, `HeapProfiler sampling is unavailable: ${getErrorMessage(error)}`)
    return await getEmptySummary(state)
  }
}

export const stop = async (session: Session, state: SampledAllocationChurnState) => {
  if (!state.supported) {
    return await getEmptySummary(state)
  }
  let profile: Dynamic
  try {
    profile = await getProfile(session)
  } catch (error) {
    if (!isUnavailableError(error)) {
      throw error
    }
    setUnsupported(state, `HeapProfiler sampling profile is unavailable: ${getErrorMessage(error)}`)
    return await getEmptySummary(state)
  } finally {
    await stopSampling(session, state)
  }
  return state.worker.invoke('SampledAllocationChurn.getSampledAllocationChurnSummary', profile, SamplingInterval)
}

const releaseProfiler = async (session: Session, state: SampledAllocationChurnState) => {
  await stopSampling(session, state)
  if (!state.enabled) {
    return
  }
  state.enabled = false
  try {
    await DevtoolsProtocolHeapProfiler.disable(session, {})
  } catch (error) {
    if (!isMethodNotFoundError(error)) {
      throw error
    }
  }
}

export const releaseResources = async (session: Session, state: SampledAllocationChurnState) => {
  try {
    await releaseProfiler(session, state)
  } finally {
    await state.worker[Symbol.asyncDispose]()
  }
}

export const compare = (before: Dynamic, after: Dynamic) => {
  return compareInV8SpecificMeasuresWorker('SampledAllocationChurn.compare', before, after)
}

export const isLeak = () => {
  return false
}

export const summary = (result: Dynamic) => {
  return getV8SpecificMeasureSummary(result)
}
