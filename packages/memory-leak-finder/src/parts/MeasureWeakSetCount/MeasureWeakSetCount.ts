import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWeakSetCount from '../GetWeakSetCount/GetWeakSetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWeakSetCount.getWeakSetCount,
  id: MeasureId.WeakSetCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
