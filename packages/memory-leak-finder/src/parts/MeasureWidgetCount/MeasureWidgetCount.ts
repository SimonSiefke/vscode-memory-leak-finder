import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWidgetCount from '../GetWidgetCount/GetWidgetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWidgetCount.getWidgetCount,
  id: MeasureId.WidgetCount,
  targets: [TargetId.Browser],
})
