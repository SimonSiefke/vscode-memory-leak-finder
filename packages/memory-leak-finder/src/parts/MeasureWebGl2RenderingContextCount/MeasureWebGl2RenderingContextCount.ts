import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWebgl2RenderingContextCount from '../GetWebgl2RenderingContextCount/GetWebgl2RenderingContextCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWebgl2RenderingContextCount.getWebgl2RenderingContextCount,
  id: MeasureId.Webgl2RenderingContextCount,
  targets: [TargetId.Browser],
})
