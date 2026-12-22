import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetOffscreenCanvasCount from '../GetOffscreenCanvasCount/GetOffscreenCanvasCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetOffscreenCanvasCount.getOffscreenCanvasCount,
  id: MeasureId.OffscreenCanvasCount,
  targets: [TargetId.Browser, TargetId.Worker],
})
