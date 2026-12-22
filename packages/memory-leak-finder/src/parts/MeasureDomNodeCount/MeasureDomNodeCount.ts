import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetDomNodeCount from '../GetDomNodeCount/GetDomNodeCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetDomNodeCount.getDomNodeCount,
  id: MeasureId.DomNodeCount,
  targets: [TargetId.Browser],
})
