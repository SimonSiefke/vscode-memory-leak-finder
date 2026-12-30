import * as MeasureId from '../MeasureId/MeasureId.ts'
import { readHeapSnapshotMetric } from '../ReadHeapSnapshotMetric/ReadHeapSnapshotMetric.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.FinalizationRegistryHoldings
export const targets = [TargetId.Node, TargetId.Browser, TargetId.Worker]
export const create = (session: Session) => [session] as const

interface Sample {
  readonly registries: number
  readonly registrations: number
  readonly distinctHoldings: number
  readonly retainedBytes: number
}
export const start = (session: Session) => readHeapSnapshotMetric<Sample>(session, 'HeapSnapshot.getFinalizationRegistryHoldings')
export const stop = start
export const compare = (before: Sample, after: Sample) => ({
  before,
  after,
  registrationsDelta: after.registrations - before.registrations,
  retainedBytesDelta: after.retainedBytes - before.retainedBytes,
})
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.retainedBytesDelta > 0
export const summary = ({ before, after }: Report) =>
  `FinalizationRegistry registrations: ${before.registrations} → ${after.registrations}, exclusively retained bytes: ${before.retainedBytes} → ${after.retainedBytes}`
