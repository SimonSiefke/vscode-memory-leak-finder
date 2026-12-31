import {
  getNamedArrayCountFromHeapSnapshotInternal,
  type NamedArrayCountItem,
} from '../GetNamedArrayCountFromHeapSnapshotInternal/GetNamedArrayCountFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const getNamedArrayCountFromHeapSnapshot = async (path: string): Promise<readonly NamedArrayCountItem[]> => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return getNamedArrayCountFromHeapSnapshotInternal(snapshot)
}
