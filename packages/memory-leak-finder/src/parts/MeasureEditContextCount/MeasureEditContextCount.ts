import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEditContextCount from '../GetEditContextCount/GetEditContextCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEditContextCount.getEditContextCount,
  id: MeasureId.EditContextCount,
  targets: [TargetId.Browser],
})
