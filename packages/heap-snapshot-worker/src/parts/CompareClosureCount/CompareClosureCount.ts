import { getClosureCountFromHeapSnapshotInternal } from '../GetClosureCountFromHeapSnapshotInternal/GetClosureCountFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

export const compareClosureCount = async (beforePath: string, afterPath: string) => {
  // Parse one snapshot at a time, so two large snapshots are never in memory together.
  const before = getClosureCountFromHeapSnapshotInternal(await prepareHeapSnapshot(beforePath, { parseStrings: true }))
  const after = getClosureCountFromHeapSnapshotInternal(await prepareHeapSnapshot(afterPath, { parseStrings: true }))
  return {
    afterCount: after,
    beforeCount: before,
  }
}
