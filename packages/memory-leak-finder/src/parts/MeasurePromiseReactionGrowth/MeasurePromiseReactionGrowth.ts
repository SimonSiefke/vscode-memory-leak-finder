import { readHeapSnapshotMetric } from '../ReadHeapSnapshotMetric/ReadHeapSnapshotMetric.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.PromiseReactionGrowth
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]
export const create = (session: Session) => [session] as const

interface Reactions {
  readonly reactions: number
  readonly promises: number
  readonly largestChain: number
}
export const start = (session: Session) => readHeapSnapshotMetric<Reactions>(session, 'HeapSnapshot.getPromiseReactionGrowth')

export const stop = start
type Sample = Awaited<ReturnType<typeof start>>
export const compare = (before: Sample, after: Sample) => ({ before, after, delta: after.reactions - before.reactions })
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = ({ before, after, delta }: Report) =>
  `Attached promise reactions: ${before.reactions} → ${after.reactions} (delta ${delta}), pending sources ${before.promises} → ${after.promises}, largest chain ${before.largestChain} → ${after.largestChain}`
