import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as PrototypeExpression from '../PrototypeExpression/PrototypeExpression.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

export const getAdoptedStyleSheetCount = async (session: Session): Promise<number> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await DevtoolsProtocolRuntime.evaluate(session, {
      expression: PrototypeExpression.ShadowRoot,
      objectGroup,
      returnByValue: false,
    })
    // Query the heap instead of walking the DOM so that closed and detached shadow roots are included.
    // Roots without a live JS wrapper (nothing in JS references them) are not visible here.
    const shadowRoots = await DevtoolsProtocolRuntime.queryObjects(session, {
      objectGroup,
      prototypeObjectId: prototype.objectId,
    })
    return await DevtoolsProtocolRuntime.callFunctionOn(session, {
      functionDeclaration: `function() {
  const getDocumentSheets = Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets').get
  const getShadowRootSheets = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'adoptedStyleSheets').get
  const getLength = (getter, object) => {
    try {
      return Reflect.apply(getter, object, []).length
    } catch {
      // A subclass prototype can inherit ShadowRoot.prototype without being a real ShadowRoot.
      return 0
    }
  }
  let count = getLength(getDocumentSheets, document)
  for (const shadowRoot of this) {
    count += getLength(getShadowRootSheets, shadowRoot)
  }
  return count
}`,
      objectGroup,
      objectId: shadowRoots.objects.objectId,
      returnByValue: true,
    })
  } finally {
    await ReleaseObjectGroup.releaseObjectGroup(session, objectGroup)
  }
}
