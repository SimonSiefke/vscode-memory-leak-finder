import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetCodeEditorWidgetCount from '../GetCodeEditorWidgetCount/GetCodeEditorWidgetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetCodeEditorWidgetCount.getCodeEditorWidgetCount,
  id: MeasureId.CodeEditorWidgetCount,
  targets: [TargetId.Browser],
})
