import { DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import * as Diagnostic from '../RuntimePerformanceDiagnostic/RuntimePerformanceDiagnostic.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import { install, type Growth } from './Tracker.ts'

export const id = MeasureId.EventEmitterListenerGrowth
export const targets = [TargetId.Node]
const key = '__memoryLeakFinderEventEmitterListenerGrowth'
export const create = Diagnostic.create
export const releaseResources = (session: Session) => Diagnostic.release(session, key)

export const start = async (session: Session) => {
  const objectGroup = ObjectGroupId.create()
  await Diagnostic.start(session, key, install)
  try {
    const prototype = await Runtime.evaluate(session, {
      expression: "process.getBuiltinModule('node:events').EventEmitter.prototype",
      objectGroup,
    })
    const { objects } = await Runtime.queryObjects(session, { prototypeObjectId: prototype.objectId, objectGroup })
    await Runtime.callFunctionOn(session, {
      objectId: objects.objectId,
      functionDeclaration: `function() { globalThis.${key}.record(this) }`,
      objectGroup,
    })
    return { started: true }
  } catch (error) {
    await releaseResources(session)
    throw error
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
}

export const stop = async (session: Session): Promise<readonly Growth[]> => {
  const rows = await Diagnostic.stop(session, key)
  if (!Array.isArray(rows)) throw new Error(rows.reason)
  return rows
}
export const compare = (_before: unknown, rows: readonly Growth[]) => rows
export const isLeak = (rows: readonly Growth[]) => rows.length > 0
export const summary = (rows: readonly Growth[]) =>
  rows
    .slice(0, 10)
    .map((row) =>
      `+${row.delta} ${row.emitter}#${row.emitterId} ${row.event} (${row.before} → ${row.after}) ${row.registrationSites.join(', ')}`.trimEnd(),
    )
    .join('\n')
