import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCanvasRenderingContext2dCount from '../GetCanvasRenderingContext2dCount/GetCanvasRenderingContext2dCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCanvasRenderingContext2dCount.getCanvasRenderingContext2dCount,
  id: MeasureId.CanvasRenderingContext2dCount,
  targets: [TargetId.Browser],
})
