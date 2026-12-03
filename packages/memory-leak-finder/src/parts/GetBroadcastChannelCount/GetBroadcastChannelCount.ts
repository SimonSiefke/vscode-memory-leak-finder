import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

const prototypeExpression = `typeof BroadcastChannel === 'function' ? BroadcastChannel.prototype : undefined`

export const getBroadcastChannelCount = async (session: Session): Promise<number> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await DevtoolsProtocolRuntime.evaluate(session, {
      expression: prototypeExpression,
      objectGroup,
      returnByValue: false,
    })
    if (!prototype || !prototype.objectId) {
      return 0
    }
    const objects = await DevtoolsProtocolRuntime.queryObjects(session, {
      objectGroup,
      prototypeObjectId: prototype.objectId,
    })
    return await DevtoolsProtocolRuntime.callFunctionOn(session, {
      functionDeclaration: `function() {
  const getName = Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'name').get
  let count = 0
  for (const object of this) {
    try {
      // The native name accessor performs a brand check, so prototype objects and
      // objects that merely inherit from BroadcastChannel.prototype throw here.
      Reflect.apply(getName, object, [])
      count++
    } catch {
      // not a BroadcastChannel instance
    }
  }
  return count
}`,
      objectGroup,
      objectId: objects.objects.objectId,
      returnByValue: true,
    })
  } finally {
    await ReleaseObjectGroup.releaseObjectGroup(session, objectGroup)
  }
}
