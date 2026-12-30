import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

const prototypeExpression = `typeof FontFace === 'function' ? FontFace.prototype : undefined`

export const getFontFaceCount = async (session: Session): Promise<number> => {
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
  const getFamily = Object.getOwnPropertyDescriptor(FontFace.prototype, 'family').get
  let count = 0
  for (const object of this) {
    try {
      Reflect.apply(getFamily, object, [])
      count++
    } catch {
      // Prototype objects inherit FontFace.prototype without being FontFace instances.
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
