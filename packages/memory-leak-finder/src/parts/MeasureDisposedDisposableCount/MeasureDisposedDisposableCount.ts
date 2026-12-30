import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetDisposedDisposableCount from '../GetDisposedDisposableCount/GetDisposedDisposableCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetDisposedDisposableCount.getDisposedDisposableCount,
  id: MeasureId.DisposedDisposableCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
