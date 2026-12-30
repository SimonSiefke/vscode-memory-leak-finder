import type { Session } from '../Session/Session.ts'
import { readHeapSnapshotMetric } from '../ReadHeapSnapshotMetric/ReadHeapSnapshotMetric.ts'

// Runtime.queryObjects also returns the prototypes of subclasses, whose size
// getter throws, so read the sizes from a heap snapshot instead.
export const getSetSize = (session: Session): Promise<number> => {
  return readHeapSnapshotMetric<number>(session, 'HeapSnapshot.getCollectionSize', 'Set')
}
