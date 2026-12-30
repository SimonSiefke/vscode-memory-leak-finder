import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetRealObjectCount from '../GetRealObjectCount/GetRealObjectCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetRealObjectCount.getRealObjectCount,
  id: MeasureId.RealObjectCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
