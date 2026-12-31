import type { Dynamic } from '../Types/Types.ts'
import { hasGrowthPerRun } from '../HasGrowthPerRun/HasGrowthPerRun.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
// TODO for large data and multiple measures, it might be bad to store much data in memory
// better to store before and after data on disk, and when comparing, read it from disk
// comparison could also happen in another worker
export const combine = (...measures: Dynamic[]) => {
  const prepare = async () => {
    let prepared = false
    for (const measure of measures) {
      if (measure.prepare) {
        prepared = (await measure.prepare()) || prepared
      }
    }
    return prepared
  }
  const start = async () => {
    const beforeMap = Object.create(null)
    for (const measure of measures) {
      beforeMap[measure.id] = await measure.start()
    }
    return beforeMap
  }
  const stop = async () => {
    const afterMap = Object.create(null)
    for (const measure of measures) {
      afterMap[measure.id] = await measure.stop()
    }
    return afterMap
  }
  const compare = async (before: Dynamic, after: Dynamic, context: Dynamic) => {
    const resultMap = Object.create(null)
    for (const measure of measures) {
      const comparison = await measure.compare(before[measure.id], after[measure.id], context)
      resultMap[measure.id] = comparison
      if (measure.isLeak) {
        const isLeak = measure.isLeak(comparison)
        const tooSmall = context?.requireGrowthPerRun && hasGrowthPerRun(comparison, context.runs) === false
        resultMap.isLeak = isLeak && !tooSmall
      }
      if (measure.summary) {
        resultMap.summary = measure.summary(comparison)
      }
    }
    return resultMap
  }
  const releaseResources = async () => {
    for (const measure of measures) {
      await measure.releaseResources()
    }
  }
  const runCompletion = async () => {
    for (const measure of measures) {
      if (measure.runCompletion) {
        await measure.runCompletion()
      }
    }
  }
  return {
    compare,
    id: MeasureId.Combined,
    prepare,
    releaseResources,
    runCompletion,
    start,
    stop,
  }
}
