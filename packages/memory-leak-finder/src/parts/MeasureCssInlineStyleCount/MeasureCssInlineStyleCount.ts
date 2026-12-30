import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCssInlineStyleCount from '../GetCssInlineStyleCount/GetCssInlineStyleCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCssInlineStyleCount.getCssInlineStyleCount,
  id: MeasureId.CssInlineStyleCount,
  targets: [TargetId.Browser],
})
