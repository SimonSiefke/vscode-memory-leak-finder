import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import { root } from '../Root/Root.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'
import type { MeasureContext } from '../Types/Types.ts'

export const id = MeasureId.RetiredResourceOwners
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

interface State {
  readonly path: string
  captured: boolean
}

export const create = (session: Session): readonly [Session, State] => [
  session,
  { path: join(root, '.vscode-heapsnapshots', 'retired-resources-' + randomUUID() + '.json'), captured: false },
]

export const start = () => ({ started: true })

export const stop = async (session: Session, state: State): Promise<string> => {
  await takeHeapSnapshot(session, state.path, { reportProgress: false })
  state.captured = true
  return state.path
}

export const compare = async (_before: unknown, path: string, context: MeasureContext) => {
  const { retiredResources, processType = 'inspected-target', runs } = context
  try {
    if (!Array.isArray(retiredResources) || !retiredResources.length) {
      return { available: false, processType, reason: 'Scenario reported no retired resource IDs' }
    }
    await using rpc = await launchHeapSnapshotWorker()
    const result = await rpc.invoke('HeapSnapshot.getRetiredResourceOwners', path, retiredResources)
    return { available: true, processType, runs, retiredResources, ...result }
  } finally {
    await rm(path, { force: true })
  }
}

export const releaseResources = async (_session: Session, state: State) => {
  // The coordinator releases the session before invoking compare.
  if (!state.captured) await rm(state.path, { force: true })
}

export const isLeak = () => false
export const summary = (report: Awaited<ReturnType<typeof compare>>) =>
  report.available
    ? `${report.processType} found ${report.ownerCount} retired resource owners and ${report.cacheCount} cache references`
    : report.reason
