import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetBlobCount from '../GetBlobCount/GetBlobCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetBlobCount.getBlobCount,
  id: MeasureId.BlobCount,
  targets: [TargetId.Browser, TargetId.Node, TargetId.Worker],
})
