import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCanvasCount from '../GetCanvasCount/GetCanvasCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCanvasCount.getCanvasCount,
  id: MeasureId.CanvasCount,
  targets: [TargetId.Browser],
})
