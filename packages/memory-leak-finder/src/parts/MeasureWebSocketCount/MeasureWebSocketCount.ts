import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWebSocketCount from '../GetWebSocketCount/GetWebSocketCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWebSocketCount.getWebSocketCount,
  id: MeasureId.WebSocketCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
