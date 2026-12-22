import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetRegexCount from '../GetRegexCount/GetRegexCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetRegexCount.getRegexCount,
  id: MeasureId.RegexCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
