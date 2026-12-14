import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DevtoolsProtocolHeapProfiler } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.RetainerCutImpact
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

interface State {
  directory: string
  isolate: string
}

interface Report {
  readonly cuts: readonly { readonly impact: { readonly bytes: number } }[]
  readonly candidateCount: number
}

export const create = (session: Session) => [session, { directory: '', isolate: '' } satisfies State] as const

const getIsolate = async (session: Session) => {
  const { result } = await session.invoke<{ result?: { id?: string } }>('Runtime.getIsolateId')
  if (!result?.id) throw new Error('retainer-cut-impact requires Runtime.getIsolateId')
  return result.id
}

const capture = async (session: Session, state: State, filename: string) => {
  await DevtoolsProtocolHeapProfiler.collectGarbage(session)
  await takeHeapSnapshot(session, join(state.directory, filename), { reportProgress: false })
  if ((await getIsolate(session)) !== state.isolate) throw new Error('V8 isolate changed during retainer-cut-impact')
}

export const start = async (session: Session, state: State) => {
  state.directory = await mkdtemp(join(tmpdir(), 'retainer-cut-'))
  try {
    await DevtoolsProtocolHeapProfiler.enable(session)
    state.isolate = await getIsolate(session)
    await capture(session, state, 'before.heapsnapshot')
    return { started: true }
  } catch (error) {
    await releaseResources(session, state)
    throw error
  }
}

export const stop = async (session: Session, state: State) => {
  await capture(session, state, 'after.heapsnapshot')
  await using worker = await launchHeapSnapshotWorker()
  return await worker.invoke(
    'HeapSnapshot.compareRetainerCutImpact',
    join(state.directory, 'before.heapsnapshot'),
    join(state.directory, 'after.heapsnapshot'),
    process.env.RETAINER_CUT_TARGET || '',
  )
}

export const releaseResources = async (session: Session, state: State) => {
  if (!state.directory) return
  const directory = state.directory
  state.directory = ''
  try {
    await DevtoolsProtocolHeapProfiler.disable(session, {})
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

export const compare = (_before: unknown, after: Report) => after
export const isLeak = () => false
export const summary = ({ cuts, candidateCount }: Report) =>
  `retainer-cut-impact tested ${cuts.length} cuts from ${candidateCount} candidates. Largest estimated impact ${cuts[0]?.impact.bytes || 0} survivor bytes.`
