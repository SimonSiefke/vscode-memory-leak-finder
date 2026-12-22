import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetSlowArrayCount from '../GetSlowArrayCount/GetSlowArrayCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetSlowArrayCount.getSlowArrayCount,
  id: MeasureId.SlowArrayCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
