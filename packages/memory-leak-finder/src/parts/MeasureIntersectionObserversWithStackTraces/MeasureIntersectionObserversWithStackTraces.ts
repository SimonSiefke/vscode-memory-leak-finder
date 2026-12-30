import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetIntersectionObserverCount from '../GetIntersectionObserverCount/GetIntersectionObserverCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetIntersectionObserverCount.getIntersectionObserverCount,
  id: MeasureId.IntersectionObserversWithStackTraces,
  targets: [TargetId.Browser],
})
