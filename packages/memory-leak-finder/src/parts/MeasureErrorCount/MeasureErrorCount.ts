import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetErrorCount2 from '../GetErrorCount2/GetErrorCount2.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetErrorCount2.getErrorCount,
  id: MeasureId.ErrorCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
