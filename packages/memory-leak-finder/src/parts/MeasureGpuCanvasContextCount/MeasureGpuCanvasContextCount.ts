import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetGpuCanvasContextCount from '../GetWebGpuCanvasContextCount/GetWebGpuCanvasContextCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetGpuCanvasContextCount.getWebGpuCanvasContextCount,
  id: MeasureId.GPUCanvasContextCount,
  targets: [TargetId.Browser],
})
