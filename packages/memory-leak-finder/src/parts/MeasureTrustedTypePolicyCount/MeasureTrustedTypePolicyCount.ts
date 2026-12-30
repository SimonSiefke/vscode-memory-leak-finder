import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetTrustedTypePolicyCount from '../GetTrustedTypePolicyCount/GetTrustedTypePolicyCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetTrustedTypePolicyCount.getTrustedTypePolicyCount,
  id: MeasureId.TrustedTypePolicyCount,
  targets: [TargetId.Browser],
})
