import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAttachedDomNodeCount from '../GetAttachedDomNodeCount/GetAttachedDomNodeCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAttachedDomNodeCount.getAttachedDomNodeCount,
  id: MeasureId.AttachedDomNodeCount,
  targets: [TargetId.Browser],
})
