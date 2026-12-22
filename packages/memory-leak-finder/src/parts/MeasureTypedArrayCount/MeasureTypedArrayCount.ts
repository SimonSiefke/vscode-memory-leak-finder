import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetTypedArrayCount from '../GetTypedArrayCount/GetTypedArrayCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetTypedArrayCount.getTypedArrayCount,
  id: MeasureId.TypedArrayCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
