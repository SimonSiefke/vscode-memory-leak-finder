import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetSetCount from '../GetSetCount/GetSetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetSetCount.getSetCount,
  id: MeasureId.SetCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
