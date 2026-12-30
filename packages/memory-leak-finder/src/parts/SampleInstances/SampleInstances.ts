import { DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import type { Session } from '../Session/Session.ts'

// The inspected function runs with the matching objects as its receiver.
// Release the entire group at each checkpoint so the baseline cannot pin objects.
export const sampleInstances = async <T>(session: Session, expression: string, sample: (this: any[]) => T): Promise<T> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await Runtime.evaluate(session, { expression, objectGroup })
    if (!prototype.objectId) throw new Error('Cannot inspect instances without a prototype')
    const { objects } = await Runtime.queryObjects(session, { prototypeObjectId: prototype.objectId, objectGroup })
    return await Runtime.callFunctionOn(session, {
      objectId: objects.objectId,
      functionDeclaration: sample.toString(),
      returnByValue: true,
      objectGroup,
    })
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
}
