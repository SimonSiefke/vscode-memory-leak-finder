import type { Dynamic } from '../Types/Types.ts'
import type { Session } from '../Session/Session.ts'
import {
  compareInV8SpecificMeasuresWorker,
  createLazyV8SpecificMeasuresWorker,
  getV8SpecificMeasureSummary,
  type V8SpecificMeasuresWorker,
} from '../LaunchV8SpecificMeasuresWorker/LaunchV8SpecificMeasuresWorker.ts'
import { getCpuProfileSourceSummary } from '../CpuProfileSourceSummary/CpuProfileSourceSummary.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { DevtoolsProtocolProfiler } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ScriptHandler from '../ScriptHandler/ScriptHandler.ts'
import type { IScriptHandler } from '../IScriptHandler/IScriptHandler.ts'

interface CpuProfileState {
  readonly scriptHandler: IScriptHandler
  readonly worker: V8SpecificMeasuresWorker
}

export const id = MeasureId.CpuProfile

export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

export const create = (session: Session) => {
  return [session, { scriptHandler: ScriptHandler.create(), worker: createLazyV8SpecificMeasuresWorker() } satisfies CpuProfileState]
}

export const start = async (session: Session, state: CpuProfileState) => {
  await state.scriptHandler.start(session)
  await DevtoolsProtocolProfiler.enable(session, {})
  await DevtoolsProtocolProfiler.start(session, {})
  return state.worker.invoke('CpuProfile.getCpuProfileSummary', {})
}

export const stop = async (session: Session, state: CpuProfileState) => {
  const result = await DevtoolsProtocolProfiler.stop(session, {})
  await state.scriptHandler.stop(session)
  return {
    profile: result?.profile || result,
    scriptMap: state.scriptHandler.scriptMap,
  }
}

export const releaseResources = async (session: Session, state: CpuProfileState) => {
  try {
    await DevtoolsProtocolProfiler.disable(session, {})
  } finally {
    await state.worker[Symbol.asyncDispose]()
  }
}

export const compare = async (before: Dynamic, after: Dynamic) => {
  const result = await compareInV8SpecificMeasuresWorker('CpuProfile.compare', before, after)
  const { sourceSelfTime } = await getCpuProfileSourceSummary(after?.profile || after, after?.scriptMap)
  const rows = Object.entries(sourceSelfTime)
    .map(([name, durationMs]) => ({ name, durationMs }))
    .sort((a, b) => b.durationMs - a.durationMs)
  // The summary from the worker is looked up by the identity of the result
  return Object.assign(result, { rows, sourceSelfTime })
}

export const isLeak = () => {
  return false
}

export const summary = (result: Dynamic) => {
  const sourceRows = (result?.rows || []).slice(0, 20).map((row: Dynamic) => `${row.name} | ${row.durationMs}`)
  return [getV8SpecificMeasureSummary(result), 'Source self time (ms):', ...sourceRows].join('\n')
}
