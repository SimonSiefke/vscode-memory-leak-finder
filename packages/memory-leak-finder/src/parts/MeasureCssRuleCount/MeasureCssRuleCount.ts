import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCssRuleCount from '../GetCssRuleCount/GetCssRuleCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCssRuleCount.getCssRuleCount,
  id: MeasureId.CssRuleCount,
  targets: [TargetId.Browser],
})
