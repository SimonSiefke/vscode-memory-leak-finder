import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetClassCount from '../GetClassCount/GetClassCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetClassCount.getClassCount,
  id: MeasureId.ClassCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
