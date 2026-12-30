import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetRequireCacheCount from '../GetRequireCacheCount/GetRequireCacheCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetRequireCacheCount.getRequireCacheCount,
  id: MeasureId.RequireCacheCount,
  targets: [TargetId.Node],
})
