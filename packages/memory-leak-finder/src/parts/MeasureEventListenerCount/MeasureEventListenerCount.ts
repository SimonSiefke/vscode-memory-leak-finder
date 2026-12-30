import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEventListenerCount from '../GetEventListenerCount/GetEventListenerCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEventListenerCount.getEventListenerCount,
  id: MeasureId.EventListenerCount,
  targets: [TargetId.Browser],
})
