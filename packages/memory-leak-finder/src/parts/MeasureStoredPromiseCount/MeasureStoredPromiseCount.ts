import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetStoredPromiseCount from '../GetStoredPromiseCount/GetStoredPromiseCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetStoredPromiseCount.getStoredPromiseCount,
  id: MeasureId.StoredPromiseCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
