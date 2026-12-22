import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEmptySetCount from '../GetEmptySetCount/GetEmptySetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEmptySetCount.getEmptySetCount,
  id: MeasureId.EmptySetCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
