import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEmptyMapCount from '../GetEmptyMapCount/GetEmptyMapCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEmptyMapCount.getEmptyMapCount,
  id: MeasureId.EmptyMapCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
