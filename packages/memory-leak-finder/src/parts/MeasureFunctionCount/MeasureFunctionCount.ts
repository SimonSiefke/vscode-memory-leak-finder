import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetFunctionCount from '../GetFunctionCount/GetFunctionCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetFunctionCount.getFunctionCount,
  id: MeasureId.FunctionCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
