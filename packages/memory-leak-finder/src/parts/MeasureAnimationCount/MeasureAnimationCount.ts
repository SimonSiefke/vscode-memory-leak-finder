import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAnimationCount from '../GetAnimationCount/GetAnimationCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAnimationCount.getAnimationCount,
  id: MeasureId.AnimationCount,
  targets: [TargetId.Browser],
})
