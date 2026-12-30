import { expect, test } from '@jest/globals'
import * as CpuProfile from '../src/parts/CpuProfile/CpuProfile.ts'
import * as GcStatistics from '../src/parts/GcStatistics/GcStatistics.ts'
import * as MeasureCompare from '../src/parts/MeasureCompare/MeasureCompare.ts'
import * as SampledAllocationChurn from '../src/parts/SampledAllocationChurn/SampledAllocationChurn.ts'
import * as V8TurbofanStats from '../src/parts/V8TurbofanStats/V8TurbofanStats.ts'

test('cpu profile compare parses the profile and formats the summary', () => {
  const profile = {
    nodes: [{ callFrame: { functionName: 'work', url: 'file:///a.js', lineNumber: 1, columnNumber: 2 }, hitCount: 2, id: 1 }],
    samples: [1, 1],
    timeDeltas: [1, 2],
  }
  const { result, summary } = MeasureCompare.compareCpuProfile({}, { profile, scriptMap: { 1: 'x' } })
  expect(result).toMatchObject({ isLeak: false, metrics: { sampleCount: 2 }, scriptMap: { 1: 'x' } })
  expect(summary).toBe(CpuProfile.formatCpuProfileSummary(CpuProfile.getCpuProfileSummary(profile)))
})

test('gc statistics compare builds rows and summary', () => {
  const metrics = GcStatistics.getGcStatistics([], 40 * 1024 * 1024, 0)
  const { result, summary } = MeasureCompare.compareGcStatistics({ metrics }, { metrics })
  expect(result.rows).toEqual(GcStatistics.toGcStatisticsRows(metrics))
  expect(summary).toBe(GcStatistics.formatGcStatisticsSummary(result.rows))
})

test('sampled allocation churn compare keeps the result shape', () => {
  const after = SampledAllocationChurn.getSampledAllocationChurnSummary(null, 32 * 1024, false, 'unsupported')
  const { result, summary } = MeasureCompare.compareSampledAllocationChurn(after, after)
  expect(result).toEqual({ ...after, isLeak: false })
  expect(summary).toBe(SampledAllocationChurn.formatSampledAllocationChurnSummary(result))
})

test('turbofan compare reports deoptimized functions and keeps raw events', () => {
  const before = V8TurbofanStats.getV8TurbofanStats([])
  const after = V8TurbofanStats.getV8TurbofanStats([{ name: 'V8.DeoptimizeCode', args: { data: { functionName: 'hot' } } }])
  const { result, summary } = MeasureCompare.compareV8TurbofanStats(before, after)
  expect(result.isLeak).toBe(false)
  expect(result.raw).toEqual({ after: after.rawEvents, before: before.rawEvents })
  expect(result.topDeoptimizedFunctions).toEqual(after.topDeoptimizedFunctions)
  expect(typeof summary).toBe('string')
})
