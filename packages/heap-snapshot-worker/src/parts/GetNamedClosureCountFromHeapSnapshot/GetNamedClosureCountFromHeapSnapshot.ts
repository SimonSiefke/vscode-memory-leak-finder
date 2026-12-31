import {
  getNamedClosureCountFromHeapSnapshotInternal,
  type ClosureNode,
} from '../GetNamedClosureCountFromHeapSnapshotInternal/GetNamedClosureCountFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const getNamedClosureCountFromHeapSnapshot = async (path: string): Promise<readonly ClosureNode[]> => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return getNamedClosureCountFromHeapSnapshotInternal(snapshot)
}
