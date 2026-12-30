import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAbortControllerCount from '../GetAbortControllerCount/GetAbortControllerCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAbortControllerCount.getAbortControllerCount,
  id: MeasureId.AbortControllerCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
