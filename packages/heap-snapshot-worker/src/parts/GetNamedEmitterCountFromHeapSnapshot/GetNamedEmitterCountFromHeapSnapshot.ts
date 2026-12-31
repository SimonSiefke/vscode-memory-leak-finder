import type { CountItem } from '../Snapshot/Snapshot.ts'
import { getNamedConstructorCountFromHeapSnapshotInternal } from '../GetNamedConstructorCountFromHeapSnapshotInternal/GetNamedConstructorCountFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const getNamedEmitterCountFromHeapSnapshot = async (path: string): Promise<readonly CountItem[]> => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return getNamedConstructorCountFromHeapSnapshotInternal(snapshot, 'Emitter')
}
