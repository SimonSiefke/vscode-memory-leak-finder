import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetStyleElementCount from '../GetStyleElementCount/GetStyleElementCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetStyleElementCount.getCanvasCount,
  id: MeasureId.StyleElementCount,
  targets: [TargetId.Browser],
})
