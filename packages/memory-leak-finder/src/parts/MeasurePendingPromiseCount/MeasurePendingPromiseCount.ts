import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetPendingPromiseCount from '../GetPendingPromiseCount/GetPendingPromiseCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetPendingPromiseCount.getPendingPromiseCount,
  id: MeasureId.PendingPromiseCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
