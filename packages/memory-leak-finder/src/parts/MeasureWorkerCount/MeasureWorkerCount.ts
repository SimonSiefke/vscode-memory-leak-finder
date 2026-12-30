import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetWorkerCount from '../GetWorkerCount/GetWorkerCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const { compare, create, id, isLeak, releaseResources, start, stop, targets } = CreateCountMeasure.createCountMeasure({
  getCount: GetWorkerCount.getWorkerCount,
  id: MeasureId.WorkerCount,
  targets: [TargetId.Browser],
})
