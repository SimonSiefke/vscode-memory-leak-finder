import type { Session } from '../Session/Session.ts'
import * as GetArrayNameMap from '../GetArrayNameMap/GetArrayNameMap.ts'

// @ts-expect-error
const getAllScopes = async (session: Session, objectGroup: string) => {
  // const scopes = await GetAllScopePropertiesInternal.getAllScopePropertiesInternal(session, objectGroup, functionObjectIds)
  // const firstObjectId = scopes[0].objectId
  // const scopeListProperties = await DevtoolsProtocolRuntime.getProperties(session, {
  //   objectId: firstObjectId,
  //   generatePreview: true,
  //   ownProperties: true,
  // })
}

export const getArrays = async (session: Session, objectGroup: string) => {
  // const prototypeDescriptor = await DevtoolsProtocolRuntime.evaluate(session, {
  //   expression: PrototypeExpression.Array,
  //   returnByValue: false,
  //   objectGroup,
  // })
  // const objects = await DevtoolsProtocolRuntime.queryObjects(session, {
  //   prototypeObjectId: prototypeDescriptor.objectId,
  //   objectGroup,
  // })
  // @ts-expect-error
  const nameMap = await GetArrayNameMap.getArrayNameMap(session, objectGroup)
  // const functionObjectIds = await GetAllFunctions.getAllFunctions(session, objectGroup)
  // functionObjectIds.length = 42 // TODO
  // const scopes = await GetAllScopePropertiesInternal.getAllScopePropertiesInternal(session, objectGroup, functionObjectIds)
  // const firstObjectId = scopes[0].objectId
  // const scopeListProperties = await DevtoolsProtocolRuntime.getProperties(session, {
  //   objectId: firstObjectId,
  //   generatePreview: true,
  //   ownProperties: true,
  // })
  // console.log('scope list:')
  // console.log(JSON.stringify(scopeListProperties, null, 2))
  // console.log('end scope list:')
  // const values = scopeListProperties
  //   .map((x) => x.value)
  //   .map((x) => {
  //     return {
  //       type: x.type,
  //       subtype: x.subtype,
  //       objectId: x.objectId,
  //       description: x.preview.description,
  //       properties: x.preview.properties,
  //     }
  //   })
  // for (const scope of values) {
  //   const scopeProperties = await DevtoolsProtocolRuntime.getProperties(session, {
  //     objectId: scope.objectId,
  //     ownProperties: true,
  //     generatePreview: false,
  //   })
  //   console.log(`scope ${scope.objectId}:`)
  //   console.log(JSON.stringify(scopeProperties, null, 2))
  //   console.log('end scope')
  // }
  // console.log(JSON.stringify(values, null, 2))
  //   const fnResult1 = await DevtoolsProtocolRuntime.callFunctionOn(session, {
  //     functionDeclaration: `function(){
  //   const objects = this
  //   let total = 0
  //   for(const object of objects){
  //     total += object.length
  //   }
  //   return total
  // }`,
  //     objectId: objects.objects.objectId,
  //     returnByValue: true,
  //     objectGroup,
  //   })
  return []
}
