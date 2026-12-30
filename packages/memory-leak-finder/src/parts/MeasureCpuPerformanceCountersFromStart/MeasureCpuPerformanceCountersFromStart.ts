import { createLinuxSpecificMeasure } from '../CreateLinuxSpecificMeasure/CreateLinuxSpecificMeasure.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'

export const { id, targets, create, start, stop, releaseResources, compare, isLeak, summary } = createLinuxSpecificMeasure(
  MeasureId.CpuPerformanceCountersFromStart,
  'CpuPerformanceCountersFromStart',
)
