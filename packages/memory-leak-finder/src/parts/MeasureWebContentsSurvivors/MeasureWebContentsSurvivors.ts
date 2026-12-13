import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as Diagnostic from '../RuntimePerformanceDiagnostic/RuntimePerformanceDiagnostic.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { install } from './Tracker.ts'

export const id = MeasureId.WebContentsSurvivors
export const targets = [TargetId.Node]
const key = '__memoryLeakFinderWebContentsSurvivors'
export const create = Diagnostic.create
export const start = (session: Session) => Diagnostic.start(session, key, install)
export const runCompletion = async (session: Session) => {
  await DevtoolsProtocolRuntime.evaluate(session, {
    expression: `globalThis[${JSON.stringify(key)}]?.checkpoint?.()`,
    returnByValue: true,
  })
}
export const stop = async (session: Session) => {
  await DevtoolsProtocolRuntime.evaluate(session, {
    expression: `globalThis[${JSON.stringify(key)}]?.settle?.()`,
    awaitPromise: true,
    returnByValue: true,
  })
  return Diagnostic.stop(session, key)
}
export const releaseResources = (session: Session) => Diagnostic.release(session, key)
export const compare = Diagnostic.compare
export const isLeak = Diagnostic.isLeak
export const summary = Diagnostic.summary
