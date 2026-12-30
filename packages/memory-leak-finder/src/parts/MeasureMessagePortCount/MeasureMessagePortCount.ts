import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetMessagePortCount from '../GetMessagePortCount/GetMessagePortCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetMessagePortCount.getMessagePortCount,
  id: MeasureId.MessagePortCount,
  targets: [TargetId.Browser, TargetId.Worker, TargetId.Node],
})
