import {
  getLargestArraysFromHeapSnapshotInternal,
  type ArrayWithCountAndName,
} from '../GetLargestArraysFromHeapSnapshotInternal/GetLargestArraysFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const getLargestArraysFromHeapSnapshot = async (path: string): Promise<readonly ArrayWithCountAndName[]> => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return getLargestArraysFromHeapSnapshotInternal(snapshot)
}
