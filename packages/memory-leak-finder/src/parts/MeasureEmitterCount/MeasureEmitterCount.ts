import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetEmitterCount from '../GetEmitterCount/GetEmitterCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetEmitterCount.getEmitterCount,
  id: MeasureId.EmitterCount,
  targets: [TargetId.Node],
})
