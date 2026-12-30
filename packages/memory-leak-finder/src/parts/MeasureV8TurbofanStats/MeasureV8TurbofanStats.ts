import type { Dynamic } from '../Types/Types.ts'
import type { Session } from '../Session/Session.ts'
import {
  compareInV8SpecificMeasuresWorker,
  createLazyV8SpecificMeasuresWorker,
  getV8SpecificMeasureSummary,
  type V8SpecificMeasuresWorker,
} from '../LaunchV8SpecificMeasuresWorker/LaunchV8SpecificMeasuresWorker.ts'
import * as DevtoolsEventType from '../DevtoolsEventType/DevtoolsEventType.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { DevtoolsProtocolTracing } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

interface TraceState {
  complete: Promise<void>
  dataLossOccurred: boolean
  dispose: () => void
  events: Dynamic[]
}

interface V8TurbofanStatsState {
  trace: TraceState
  readonly worker: V8SpecificMeasuresWorker
}

export const id = MeasureId.V8TurbofanStats

export const targets = [TargetId.Browser]

const emptyTraceState = (): TraceState => {
  return {
    complete: Promise.resolve(),
    dataLossOccurred: false,
    dispose() {},
    events: [],
  }
}

const removeListener = (session: Dynamic, event: string, listener: Dynamic): void => {
  if (typeof session.off === 'function') {
    session.off(event, listener)
  }
  if (session.listeners?.[event] === listener) {
    delete session.listeners[event]
  }
}

const addListener = (session: Session, event: string, listener: Dynamic): void => {
  if (typeof session.on !== 'function') {
    throw new Error(`V8 TurboFan stats require a session with event listener support`)
  }
  session.on(event, listener)
}

const createTraceState = (session: Session): TraceState => {
  const events: Dynamic[] = []
  const { promise, resolve } = Promise.withResolvers<void>()
  let disposed = false
  const state: TraceState = {
    complete: promise,
    dataLossOccurred: false,
    dispose: cleanup,
    events,
  }
  function cleanup(): void {
    if (disposed) {
      return
    }
    disposed = true
    removeListener(session, DevtoolsEventType.TracingDataCollected, handleDataCollected)
    removeListener(session, DevtoolsEventType.TracingTracingComplete, handleTracingComplete)
  }
  function handleDataCollected(message: Dynamic): void {
    const value = message?.params?.value
    if (Array.isArray(value)) {
      events.push(...value)
    }
  }
  function handleTracingComplete(message: Dynamic): void {
    state.dataLossOccurred = message?.params?.dataLossOccurred === true
    cleanup()
    resolve()
  }
  addListener(session, DevtoolsEventType.TracingDataCollected, handleDataCollected)
  addListener(session, DevtoolsEventType.TracingTracingComplete, handleTracingComplete)
  return state
}

const getTraceOptions = () => {
  return {
    transferMode: 'ReportEvents',
    traceConfig: {
      includedCategories: [
        '-*',
        'v8',
        'disabled-by-default-v8.compile',
        'disabled-by-default-v8.turbofan',
        'disabled-by-default-v8.wasm.turbofan',
        'disabled-by-default-v8.turbofan_stats',
        'disabled-by-default-v8.turbofan_statistics',
      ],
      recordMode: 'recordUntilFull',
    },
  }
}

export const create = (session: Session) => {
  const state: V8TurbofanStatsState = {
    trace: emptyTraceState(),
    worker: createLazyV8SpecificMeasuresWorker(),
  }
  return [session, state]
}

export const start = async (session: Session, state: V8TurbofanStatsState) => {
  state.trace = createTraceState(session)
  await DevtoolsProtocolTracing.start(session, getTraceOptions())
  return state.worker.invoke('V8TurbofanStats.getV8TurbofanStats', [])
}

export const stop = async (session: Session, state: V8TurbofanStatsState) => {
  await DevtoolsProtocolTracing.end(session, {})
  await state.trace.complete
  return state.worker.invoke('V8TurbofanStats.getV8TurbofanStats', state.trace.events, state.trace.dataLossOccurred)
}

export const releaseResources = async (_session: Session, state: V8TurbofanStatsState) => {
  state.trace.dispose()
  await state.worker[Symbol.asyncDispose]()
}

export const compare = (before: Dynamic, after: Dynamic) => {
  return compareInV8SpecificMeasuresWorker('V8TurbofanStats.compare', before, after)
}

export const isLeak = () => {
  return false
}

export const summary = (result: Dynamic) => {
  return getV8SpecificMeasureSummary(result)
}
