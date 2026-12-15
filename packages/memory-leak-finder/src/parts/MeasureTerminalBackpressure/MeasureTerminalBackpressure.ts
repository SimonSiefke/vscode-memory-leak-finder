import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as Diagnostic from '../RuntimePerformanceDiagnostic/RuntimePerformanceDiagnostic.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { install } from './Tracker.ts'

export const id = MeasureId.TerminalBackpressure
export const targets = [TargetId.Node]
const key = '__memoryLeakFinderTerminalBackpressure'
export const create = Diagnostic.create
export const start = async (session: Session) => {
  const result = await Diagnostic.start(session, key, install)
  if (!result.available) return result
  // A scenario can create its terminal in setup before measurement begins.
  const objectGroup = ObjectGroupId.create()
  try {
    const proto = await DevtoolsProtocolRuntime.evaluate(session, {
      expression: `globalThis[${JSON.stringify(key)}].prototype`,
      objectGroup,
      returnByValue: false,
    })
    const instances = await DevtoolsProtocolRuntime.queryObjects(session, { objectGroup, prototypeObjectId: proto.objectId })
    await DevtoolsProtocolRuntime.callFunctionOn(session, {
      functionDeclaration: `function(){ for (const terminal of this) globalThis[${JSON.stringify(key)}].attach(terminal) }`,
      objectGroup,
      objectId: instances.objects.objectId,
      returnByValue: true,
    })
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
  return result
}
export const runCompletion = async (session: Session) => {
  await DevtoolsProtocolRuntime.evaluate(session, {
    expression: `globalThis[${JSON.stringify(key)}]?.checkpoint?.()`,
    returnByValue: true,
  })
}
export const stop = (session: Session) => Diagnostic.stop(session, key)
export const releaseResources = (session: Session) => Diagnostic.release(session, key)
export const compare = Diagnostic.compare
export const isLeak = Diagnostic.isLeak
export const summary = Diagnostic.summary
