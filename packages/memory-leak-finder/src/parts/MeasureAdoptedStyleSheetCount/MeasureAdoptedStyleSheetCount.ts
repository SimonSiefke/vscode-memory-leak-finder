import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAdoptedStyleSheetCount from '../GetAdoptedStyleSheetCount/GetAdoptedStyleSheetCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAdoptedStyleSheetCount.getAdoptedStyleSheetCount,
  id: MeasureId.AdoptedStyleSheetCount,
  targets: [TargetId.Browser],
})
