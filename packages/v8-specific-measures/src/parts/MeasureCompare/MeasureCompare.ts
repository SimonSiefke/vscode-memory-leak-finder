import * as CpuProfile from '../CpuProfile/CpuProfile.ts'
import * as GcStatistics from '../GcStatistics/GcStatistics.ts'
import * as SampledAllocationChurn from '../SampledAllocationChurn/SampledAllocationChurn.ts'
import type { Dynamic } from '../Types/Types.ts'
import * as V8TurbofanStats from '../V8TurbofanStats/V8TurbofanStats.ts'

// compare results are informational only; the formatted summary is computed here so
// the main process never has to load the parsing and formatting code.

export interface MeasureComparison {
  readonly result: Dynamic
  readonly summary: string
}

export const compareCpuProfile = (before: Dynamic, after: Dynamic): MeasureComparison => {
  const profile = after?.profile || after
  const summary = CpuProfile.getCpuProfileSummary(profile)
  const result = {
    isLeak: false,
    metrics: summary.metrics,
    raw: {
      after,
      before,
    },
    scriptMap: after?.scriptMap || {},
    topSelfTime: summary.topSelfTime,
    topTotalTime: summary.topTotalTime,
  }
  return { result, summary: CpuProfile.formatCpuProfileSummary(summary) }
}

export const compareGcStatistics = (before: Dynamic, after: Dynamic): MeasureComparison => {
  const metrics = after.metrics
  const rows = GcStatistics.toGcStatisticsRows(metrics)
  const result = {
    isLeak: false,
    metrics,
    raw: {
      after,
      before,
    },
    rows,
  }
  return { result, summary: GcStatistics.formatGcStatisticsSummary(rows) }
}

export const compareSampledAllocationChurn = (
  _before: SampledAllocationChurn.SampledAllocationChurnSummary,
  after: SampledAllocationChurn.SampledAllocationChurnSummary,
): MeasureComparison => {
  const result: SampledAllocationChurn.SampledAllocationChurnResult = {
    isLeak: false,
    metrics: after.metrics,
    samplingIntervalBytes: after.samplingIntervalBytes,
    supported: after.supported,
    topSelfBytes: after.topSelfBytes,
    topStacks: after.topStacks,
    unsupportedReason: after.unsupportedReason,
  }
  return { result, summary: SampledAllocationChurn.formatSampledAllocationChurnSummary(result) }
}

export const compareV8TurbofanStats = (before: Dynamic, after: Dynamic): MeasureComparison => {
  const result = {
    isLeak: false,
    metrics: after.metrics,
    raw: {
      after: after.rawEvents,
      before: before.rawEvents,
    },
    topDeoptimizedFunctions: after.topDeoptimizedFunctions,
    topOptimizedFunctions: after.topOptimizedFunctions,
    topPhases: after.topPhases,
  }
  const summary = V8TurbofanStats.formatV8TurbofanStatsSummary({
    metrics: result.metrics,
    rawEvents: [],
    topDeoptimizedFunctions: result.topDeoptimizedFunctions,
    topOptimizedFunctions: result.topOptimizedFunctions,
    topPhases: result.topPhases,
  })
  return { result, summary }
}
