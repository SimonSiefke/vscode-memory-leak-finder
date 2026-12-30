import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetBroadcastChannelCount from '../GetBroadcastChannelCount/GetBroadcastChannelCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetBroadcastChannelCount.getBroadcastChannelCount,
  id: MeasureId.BroadcastChannelCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
