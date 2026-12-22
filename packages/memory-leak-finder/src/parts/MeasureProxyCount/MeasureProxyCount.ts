import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetProxyCount from '../GetProxyCount/GetProxyCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetProxyCount.getProxyCount,
  id: MeasureId.ProxyCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
