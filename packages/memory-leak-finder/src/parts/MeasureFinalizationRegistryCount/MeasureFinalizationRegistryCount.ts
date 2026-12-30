import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetFinalizationRegistryCount from '../GetFinalizationRegistryCount/GetFinalizationRegistryCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetFinalizationRegistryCount.getFinalizationRegistryCount,
  id: MeasureId.FinalizationRegistryCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
