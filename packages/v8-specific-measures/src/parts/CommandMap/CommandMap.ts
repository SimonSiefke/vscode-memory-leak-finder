import * as CpuProfile from '../CpuProfile/CpuProfile.ts'
import * as GcStatistics from '../GcStatistics/GcStatistics.ts'
import * as MeasureCompare from '../MeasureCompare/MeasureCompare.ts'
import * as SampledAllocationChurn from '../SampledAllocationChurn/SampledAllocationChurn.ts'
import type { Dynamic } from '../Types/Types.ts'
import * as V8TurbofanStats from '../V8TurbofanStats/V8TurbofanStats.ts'

export const commandMap: Readonly<Record<string, (...args: readonly Dynamic[]) => Dynamic>> = {
  'CpuProfile.compare': MeasureCompare.compareCpuProfile,
  'CpuProfile.getCpuProfileSummary': CpuProfile.getCpuProfileSummary,
  'GcStatistics.compare': MeasureCompare.compareGcStatistics,
  'GcStatistics.getGcStatistics': GcStatistics.getGcStatistics,
  'SampledAllocationChurn.compare': MeasureCompare.compareSampledAllocationChurn,
  'SampledAllocationChurn.getSampledAllocationChurnSummary': SampledAllocationChurn.getSampledAllocationChurnSummary,
  'SampledAllocationChurn.getSampledProfileBytes': SampledAllocationChurn.getSampledProfileBytes,
  'V8TurbofanStats.compare': MeasureCompare.compareV8TurbofanStats,
  'V8TurbofanStats.getV8TurbofanStats': V8TurbofanStats.getV8TurbofanStats,
}
