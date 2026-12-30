import { createLinuxSpecificMeasure } from '../CreateLinuxSpecificMeasure/CreateLinuxSpecificMeasure.ts'
import * as GetElectronWindowProcessId from '../GetElectronWindowProcessId/GetElectronWindowProcessId.ts'
import { getPerformanceSamples } from '../GetPerformanceSamples/GetPerformanceSamples.ts'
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

const measure = createLinuxSpecificMeasure(MeasureId.CpuPerformanceCounters, 'CpuPerformanceCounters', { getStartArgs })

export const { id, targets, create, start, stop, releaseResources, isLeak, summary } = measure

export const compare: typeof measure.compare = async (before, after, context, state) => {
  const result = await measure.compare(before, after, context, state)
  // The summary from the worker is looked up by the identity of the result
  return Object.assign(result, { performanceSamples: getPerformanceSamples(context) })
}
