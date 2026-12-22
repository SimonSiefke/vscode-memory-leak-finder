import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetTextDecoderCount from '../GetTextDecoderCount/GetTextDecoderCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetTextDecoderCount.getTextDecoderCount,
  id: MeasureId.TextDecoderCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
