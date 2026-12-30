import { createCountMeasure } from '../CreateCountMeasure/CreateCountMeasure.ts'
import { DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as PrototypeExpression from '../PrototypeExpression/PrototypeExpression.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

// Chrome exposes getEventListeners only in the inspector command line API.
// Capture it during evaluate so we can count all signals in one callFunctionOn.
const readListeners = `typeof globalThis.process?.getBuiltinModule === 'function'
  ? (signal) => process.getBuiltinModule('node:events').getEventListeners(signal, 'abort').length
  : ((listeners) => (signal) => listeners(signal).abort?.length ?? 0)(getEventListeners)`

export const getCount = async (session: Session): Promise<number> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await Runtime.evaluate(session, { expression: PrototypeExpression.AbortSignal, objectGroup })
    const { objects } = await Runtime.queryObjects(session, { prototypeObjectId: prototype.objectId, objectGroup })
    const reader = await Runtime.evaluate(session, { expression: readListeners, includeCommandLineAPI: true, objectGroup })
    return await Runtime.callFunctionOn(session, {
      objectId: objects.objectId,
      functionDeclaration: 'function(count) { return this.reduce((sum, signal) => sum + count(signal), 0) }',
      arguments: [{ objectId: reader.objectId }],
      returnByValue: true,
      objectGroup,
    })
  } finally {
    // Keeping the query result until stop would pin every signal in the baseline.
    await releaseObjectGroup(session, objectGroup)
  }
}

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = createCountMeasure({
  getCount,
  id: MeasureId.AbortSignalListenerCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
