import type { Dynamic } from '../Types/Types.ts'

export const getPerformanceSamples = (context: Dynamic): readonly Dynamic[] => {
  if (!Array.isArray(context?.testRunResults)) {
    return []
  }
  return context.testRunResults
    .map((result: Dynamic) => result?.performanceScenario)
    .filter((result: Dynamic) => result && typeof result.latencyMs === 'number')
}
