import type { Dynamic } from '../Types/Types.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'

export const compareClosureCount = async (beforePath: string, afterPath: string, _context: Dynamic): Promise<Dynamic> => {
  await using rpc = await launchHeapSnapshotWorker()
  const { afterCount, beforeCount } = await rpc.invoke('HeapSnapshot.compareClosureCount', beforePath, afterPath)
  return {
    after: afterCount,
    before: beforeCount,
  }
}
