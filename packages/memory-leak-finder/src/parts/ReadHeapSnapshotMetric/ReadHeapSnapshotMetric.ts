import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import type { Session } from '../Session/Session.ts'

// Reduce each snapshot to its metrics immediately so only one file is needed.
export const readHeapSnapshotMetric = async <T>(session: Session, command: string, ...args: readonly unknown[]): Promise<T> => {
  const directory = await mkdtemp(join(tmpdir(), 'heap-metric-'))
  try {
    const path = join(directory, 'snapshot.heapsnapshot')
    await takeHeapSnapshot(session, path, { reportProgress: false })
    await using worker = await launchHeapSnapshotWorker()
    return await worker.invoke(command, path, ...args)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
