import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

export const getWebSocketCount = async (session: Session): Promise<number> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await DevtoolsProtocolRuntime.evaluate(session, {
      // Node versions before 22 have no global WebSocket.
      expression: `globalThis.WebSocket?.prototype`,
      objectGroup,
      returnByValue: false,
    })
    if (!prototype?.objectId) {
      return 0
    }
    const objects = await DevtoolsProtocolRuntime.queryObjects(session, {
      objectGroup,
      prototypeObjectId: prototype.objectId,
    })
    return await DevtoolsProtocolRuntime.callFunctionOn(session, {
      functionDeclaration: `function() {
  const getReadyState = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'readyState').get
  const CLOSED = 3
  let count = 0
  for (const object of this) {
    try {
      if (Reflect.apply(getReadyState, object, []) !== CLOSED) {
        count++
      }
    } catch {
      // Prototypes and objects inheriting WebSocket.prototype without being real sockets.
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
