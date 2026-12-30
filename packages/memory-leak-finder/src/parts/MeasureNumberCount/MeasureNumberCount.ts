import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetNumberCount from '../GetNumberCount/GetNumberCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetNumberCount.getNumberCount,
  id: MeasureId.NumberCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
