import type { Dynamic } from '../Types/Types.ts'
import * as CamelCase from '../CamelCase/CamelCase.ts'
interface Measure {
  readonly create?: (session: Dynamic) => Dynamic
  readonly id: string
}
export const getMeasure = (MemoryLeakFinder: Dynamic, measureId: string): Measure => {
  const camelCaseId = CamelCase.camelCase(measureId)
  for (const measure of Object.values(MemoryLeakFinder.Measures)) {
    // @ts-expect-error
    if (measure.id === camelCaseId) {
      // @ts-expect-error
      return measure
    }
  }
  if (!measureId) {
    return MemoryLeakFinder.Measures.MeasureEventListenerCount
  }
  throw new Error(`measure not found ${measureId}`)
}
