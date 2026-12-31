import {
  compareHeapSnapshotFunctionsInternal2,
  type CleanCompareResult,
  type CompareFunctionsOptions,
} from '../CompareHeapSnapshotsFunctionsInternal2/CompareHeapSnapshotsFunctionsInternal2.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const compareHeapSnapshotFunctions2 = async (
  pathA: string,
  pathB: string,
  options: CompareFunctionsOptions,
): Promise<readonly CleanCompareResult[]> => {
  const [snapshotA, snapshotB] = await Promise.all([
    // only the locations are needed to count the functions before
    prepareHeapSnapshot(pathA, {
      parseEdges: false,
      parseNodes: false,
    }),
    prepareHeapSnapshot(pathB, {
      parseEdges: false,
      parseStrings: true,
    }),
  ])
  const result = await compareHeapSnapshotFunctionsInternal2(snapshotA, snapshotB, options)
  return result
}
