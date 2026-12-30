import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetSymbolCount from '../GetSymbolCount/GetSymbolCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetSymbolCount.getSymbolCount,
  id: MeasureId.SymbolCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
