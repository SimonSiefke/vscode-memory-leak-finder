import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetActiveTimeoutCount from '../GetActiveTimeoutCount/GetActiveTimeoutCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetActiveTimeoutCount.getActiveTimeoutCount,
  id: MeasureId.ActiveTimeoutCount,
  targets: [TargetId.Browser, TargetId.Node],
})
