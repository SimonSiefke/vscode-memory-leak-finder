import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWeakRefCount from '../GetWeakRefCount/GetWeakRefCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWeakRefCount.getWeakRefCount,
  id: MeasureId.WeakRefCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
