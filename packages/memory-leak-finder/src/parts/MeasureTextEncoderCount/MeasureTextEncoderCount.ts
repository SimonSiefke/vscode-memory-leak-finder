import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetTextEncoderCount from '../GetTextEncoderCount/GetTextEncoderCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetTextEncoderCount.getTextEncoderCount,
  id: MeasureId.TextEncoderCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
