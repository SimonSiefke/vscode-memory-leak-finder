import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetSetSize from '../GetSetSize/GetSetSize.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetSetSize.getSetSize,
  id: MeasureId.SetSize,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
