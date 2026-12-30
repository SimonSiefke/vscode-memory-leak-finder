import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetMapSize from '../GetMapSize/GetMapSize.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetMapSize.getMapSize,
  id: MeasureId.MapSize,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
