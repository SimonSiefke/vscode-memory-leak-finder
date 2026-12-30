import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetFontFaceCount from '../GetFontFaceCount/GetFontFaceCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetFontFaceCount.getFontFaceCount,
  id: MeasureId.FontFaceCount,
  targets: [TargetId.Browser, TargetId.Worker],
})
