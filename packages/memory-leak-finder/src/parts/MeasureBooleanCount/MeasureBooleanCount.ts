import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetBooleanCount from '../GetBooleanCount/GetBooleanCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetBooleanCount.getBooleanCount,
  id: MeasureId.BooleanCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
