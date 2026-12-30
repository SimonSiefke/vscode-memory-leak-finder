import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAbortSignalCount from '../GetAbortSignalCount/GetAbortSignalCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAbortSignalCount.getAbortSignalCount,
  id: MeasureId.AbortSignalCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
