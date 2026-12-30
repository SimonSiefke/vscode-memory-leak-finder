import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetAudioContextCount from '../GetAudioContextCount/GetAudioContextCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetAudioContextCount.getAudioContextCount,
  id: MeasureId.AudioContextCount,
  targets: [TargetId.Browser],
})
