import { createLinuxSpecificMeasure } from '../CreateLinuxSpecificMeasure/CreateLinuxSpecificMeasure.ts'
import * as GetElectronWindowProcessId from '../GetElectronWindowProcessId/GetElectronWindowProcessId.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Dynamic } from '../Types/Types.ts'

// perf stat runs in the linux-specific-measures worker; resolving the window process
// needs the DevTools connection, so that part stays in this process.
const getStartArgs = async ({
  electronWebSocketUrl = '',
  targetId = '',
  webSocketCompression = false,
}: Dynamic): Promise<readonly Dynamic[]> => {
  return [await GetElectronWindowProcessId.getElectronWindowProcessId(electronWebSocketUrl, targetId, webSocketCompression)]
}

export const { id, targets, create, start, stop, releaseResources, compare, isLeak, summary } = createLinuxSpecificMeasure(
  MeasureId.CpuPerformanceCounters,
  'CpuPerformanceCounters',
  { getStartArgs },
)
