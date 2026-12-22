import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCssStyleSheetCount from '../GetCssStyleSheetCount/GetCssStyleSheetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCssStyleSheetCount.getCssStyleSheetCount,
  id: MeasureId.CssStyleSheetCount,
  targets: [TargetId.Browser],
})
