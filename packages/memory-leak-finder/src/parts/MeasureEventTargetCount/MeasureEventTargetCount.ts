import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEventTargetCount from '../GetEventTargetCount/GetEventTargetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEventTargetCount.getEventTargetCount,
  id: MeasureId.EventTargetCount,
  targets: [TargetId.Browser],
})
