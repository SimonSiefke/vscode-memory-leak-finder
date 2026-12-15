import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { type CollectionRow, getHeapIds, sample } from '../CollectionCensus/CollectionCensus.ts'
import { DevtoolsProtocolHeapProfiler as HeapProfiler, DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import { root } from '../Root/Root.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.GrowingCollectionsByOwner
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]
const limit = 100

interface State {
  readonly objectGroup: string
  trackerId: string
  run: number
}

interface Owner {
  readonly path: readonly string[]
  readonly retainedBytes: number
}

export const create = (session: Session): readonly [Session, State] => [
  session,
  { objectGroup: ObjectGroupId.create(), trackerId: '', run: 0 },
]

export const releaseResources = async (session: Session, state: State): Promise<void> => {
  if (!state.trackerId) return
  state.trackerId = ''
  try {
    await releaseObjectGroup(session, state.objectGroup)
  } finally {
    await HeapProfiler.disable(session, {})
  }
}

export const start = async (session: Session, state: State) => {
  const tracker = await Runtime.evaluate(session, {
    expression: '({ histories: new WeakMap(), nextId: 1 })',
    objectGroup: state.objectGroup,
    returnByValue: false,
  })
  state.trackerId = tracker.objectId
  state.run = 0
  try {
    await HeapProfiler.enable(session)
    await sample(session, state.trackerId, 0)
    return { started: true }
  } catch (error) {
    await releaseResources(session, state)
    throw error
  }
}

export const runCompletion = async (session: Session, state: State) => {
  await sample(session, state.trackerId, ++state.run)
}

export const stop = async (session: Session, state: State) => {
  // Re-read the last checkpoint after any settling delay, without adding a run.
  const runs = Math.max(1, state.run)
  const rows = await sample(session, state.trackerId, runs, true)
  const growing = rows.filter((row) => row.firstRun === 0).sort((a, b) => b.delta - a.delta)
  const created = rows.filter((row) => row.firstRun > 0).sort((a, b) => b.size - a.size)
  const candidates = [...growing.slice(0, limit), ...created.slice(0, limit)]
  let heapIds = new Map<number, string>()
  let owners: Record<string, Owner> = {}
  if (candidates.length) {
    const path = join(root, '.vscode-heapsnapshots', 'collections-' + randomUUID() + '.json')
    try {
      await takeHeapSnapshot(session, path, { reportProgress: false })
      heapIds = await getHeapIds(session, state.trackerId, candidates)
      if (heapIds.size) {
        await using rpc = await launchHeapSnapshotWorker()
        owners = await rpc.invoke('HeapSnapshot.getCollectionOwners', path, [...heapIds.values()])
      }
    } finally {
      await rm(path, { force: true })
    }
  }
  const withOwner = (row: CollectionRow) => {
    const heapId = heapIds.get(row.id)
    const owner = heapId ? owners[heapId] : undefined
    return { ...row, heapId: heapId ?? null, ownerPath: owner?.path ?? null, retainedBytes: owner?.retainedBytes ?? null }
  }
  return {
    runs,
    growingCount: growing.length,
    growing: growing.slice(0, limit).map(withOwner),
    createdCount: created.length,
    created: created.slice(0, limit).map(withOwner),
  }
}

type Report = Awaited<ReturnType<typeof stop>>
export const compare = (_before: unknown, after: Report) => after
export const isLeak = () => false
export const summary = (report: Report) => `${report.growingCount} growing collections, ${report.createdCount} new nonempty collections`
