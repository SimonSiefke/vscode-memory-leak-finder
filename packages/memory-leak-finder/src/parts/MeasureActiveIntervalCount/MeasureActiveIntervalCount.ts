import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetActiveIntervalCount from '../GetActiveIntervalCount/GetActiveIntervalCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetActiveIntervalCount.getActiveIntervalCount,
  id: MeasureId.ActiveIntervalCount,
  targets: [TargetId.Browser, TargetId.Node],
})
