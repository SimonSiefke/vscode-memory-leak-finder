import type { Dynamic } from '../Types/Types.ts'
import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as PartitionArray from '../PartitionArray/PartitionArray.ts'
import * as PrototypeExpression from '../PrototypeExpression/PrototypeExpression.ts'
const ArrayChunkSize = 100000
const isEnumerable = (property: Dynamic) => {
  return property.enumerable
}
const getObjectId = (result: Dynamic) => {
  return result.objectId
}
const getValue = (result: Dynamic) => {
  return result.value
}
const getEnumerableValues = (result: Dynamic) => {
  return result.filter(isEnumerable).map(getValue)
}
export const startTrackingArrays = async (session: Session, objectGroup: string) => {
  const arrayDescriptor = await DevtoolsProtocolRuntime.evaluate(session, {
    expression: PrototypeExpression.Array,
    objectGroup,
    returnByValue: false,
  })
  const arrays = await DevtoolsProtocolRuntime.queryObjects(session, {
    objectGroup,
    prototypeObjectId: arrayDescriptor.objectId,
  })
  // partition array into smaller arrays to avoid zlib error
  const smallerArrays = await PartitionArray.partitionArray(session, objectGroup, arrays.objects.objectId, ArrayChunkSize)
  const smallerArrayProperties = await DevtoolsProtocolRuntime.getProperties(session, {
    objectId: smallerArrays.objectId,
    ownProperties: true,
  })
  // @ts-expect-error
  const enumerableObjectIds = getEnumerableValues(smallerArrayProperties.result).map(getObjectId)
  // @ts-expect-error
  const fullMap = Object.create(null)
  // for (const objectId of enumerableObjectIds) {
  //   const fnResult3 = await DevtoolsProtocolRuntime.getProperties(session, {
  //     objectId: objectId,
  //     generatePreview: false,
  //     ownProperties: true,
  //   })
  //   const enumerableValueObjectIds = getEnumerableValues(fnResult3.result).map(getObjectId).slice(0, 10)
  //   const subProperties = await Promise.all(
  //     enumerableValueObjectIds.map(async (objectId) => {
  //       const fnResult4 = await DevtoolsProtocolRuntime.getProperties(session, {
  //         objectId: objectId,
  //         generatePreview: false,
  //         ownProperties: true,
  //         // nonIndexedPropertiesOnly: true,
  //       })
  //       console.log({ fnResult4: fnResult4.internalProperties })
  //       return fnResult4
  //     }),
  //   )
  //   // console.log({ fnResult3: enumerableValues })
  // }
  return []
}
