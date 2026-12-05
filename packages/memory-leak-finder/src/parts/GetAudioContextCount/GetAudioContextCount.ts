import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

const prototypeExpression = `typeof BaseAudioContext === 'function' ? BaseAudioContext.prototype : undefined`

// Counts AudioContext and OfflineAudioContext instances that have not been closed.
// The native state getter is used so that application-defined getters never run.
const countOpenAudioContexts = `function() {
  const getState = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get
  let count = 0
  for (const object of this) {
    try {
      if (Reflect.apply(getState, object, []) !== 'closed') {
        count++
      }
    } catch {
      // Prototype objects inherit BaseAudioContext.prototype without having audio context internal slots.
    }
  }
  return count
}`

export const getAudioContextCount = async (session: Session): Promise<number> => {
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
      functionDeclaration: countOpenAudioContexts,
      objectGroup,
      objectId: objects.objects.objectId,
      returnByValue: true,
    })
  } finally {
    await ReleaseObjectGroup.releaseObjectGroup(session, objectGroup)
  }
}
