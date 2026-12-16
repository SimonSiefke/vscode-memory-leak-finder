import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DevtoolsProtocolHeapProfiler } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import type { IScriptHandler } from '../IScriptHandler/IScriptHandler.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ScriptHandler from '../ScriptHandler/ScriptHandler.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.SurvivorsByRun
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

interface State {
  readonly checkpoints: number[]
  directory: string
  isolate: string
  run: number
  scripts: IScriptHandler
  worker?: Awaited<ReturnType<typeof launchHeapSnapshotWorker>>
}

export const create = (session: Session) => {
  const state: State = { checkpoints: [], directory: '', isolate: '', run: 0, scripts: ScriptHandler.create() }
  return [session, state] as const
}

const getIsolate = async (session: Session) => {
  const { result } = await session.invoke<{ result?: { id?: string } }>('Runtime.getIsolateId')
  if (!result?.id) throw new Error('survivors-by-run requires Runtime.getIsolateId')
  return result.id
}

const capture = async (session: Session, state: State, final: boolean) => {
  const isolate = await getIsolate(session)
  if (state.isolate && isolate !== state.isolate) {
    // IDs and script locations cannot be compared across isolates.
    state.checkpoints.length = 0
    await state.scripts.stop(session)
    state.scripts = ScriptHandler.create()
    await state.scripts.start(session)
  }
  state.isolate = isolate
  const { checkpoints, run } = state
  const lastIndex = checkpoints.length - 1
  if (checkpoints[lastIndex] === run) return
  if (!final && lastIndex >= 0 && (run - checkpoints[0]) % 4 !== 1) return
  const path = join(state.directory, 'current.heapsnapshot')
  // Only the final snapshot needs strings and retaining paths. Reduce each
  // earlier snapshot to live IDs just before overwriting the single file.
  if (lastIndex >= 0) {
    await state.worker!.invoke('HeapSnapshot.recordSurvivorCheckpoint', path, lastIndex)
  }
  await DevtoolsProtocolHeapProfiler.collectGarbage(session)
  await takeHeapSnapshot(session, path, { reportProgress: false })
  if ((await getIsolate(session)) !== isolate) throw new Error('V8 isolate changed during heap snapshot capture')
  checkpoints.push(run)
}

export const start = async (session: Session, state: State) => {
  state.checkpoints.length = 0
  state.isolate = ''
  state.run = 0
  state.directory = await mkdtemp(join(tmpdir(), 'survivors-'))
  state.worker = await launchHeapSnapshotWorker()
  await state.scripts.start(session)
  await DevtoolsProtocolHeapProfiler.enable(session)
  await capture(session, state, false)
  return { started: true }
}

export const runCompletion = async (session: Session, state: State) => {
  state.run++
  await capture(session, state, false)
}

export const stop = async (session: Session, state: State) => {
  await capture(session, state, true)
  if (state.checkpoints.length < 2) throw new Error('survivors-by-run requires at least one complete run in the final V8 isolate')
  return state.worker!.invoke(
    'HeapSnapshot.finishSurvivorsByRun',
    join(state.directory, 'current.heapsnapshot'),
    state.checkpoints,
    state.scripts.scriptMap,
  )
}

export const releaseResources = async (session: Session, state: State) => {
  const { worker, directory } = state
  if (!directory) return
  state.directory = ''
  delete state.worker
  try {
    await state.scripts.stop(session).catch(() => {})
    await DevtoolsProtocolHeapProfiler.disable(session, {}).catch(() => {})
    await worker?.[Symbol.asyncDispose]()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

interface Report {
  readonly checkpoints: readonly number[]
  readonly locationCount: number
  readonly survivors: number
}

export const compare = (_before: unknown, after: Report) => after
export const isLeak = () => false
export const summary = ({ checkpoints, locationCount, survivors }: Report) =>
  `survivors-by-run measured ${survivors} new survivors at ${locationCount} locations across checkpoints ${checkpoints.join(', ')}`
