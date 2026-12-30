import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetUrlCount from '../GetUrlCount/GetUrlCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetUrlCount.getUrlCount,
  id: MeasureId.UrlCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
