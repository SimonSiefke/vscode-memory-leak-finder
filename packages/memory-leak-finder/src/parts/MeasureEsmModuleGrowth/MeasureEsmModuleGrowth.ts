import * as MeasureId from '../MeasureId/MeasureId.ts'
import { readHeapSnapshotMetric } from '../ReadHeapSnapshotMetric/ReadHeapSnapshotMetric.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.EsmModuleGrowth
export const targets = [TargetId.Node]
export const create = (session: Session) => [session] as const

interface Sample {
  readonly count: number
  readonly groups: readonly { readonly url: string; readonly count: number }[]
}

export const start = (session: Session) => readHeapSnapshotMetric<Sample>(session, 'HeapSnapshot.getEsmModuleGrowth')
export const stop = start
export const compare = (before: Sample, after: Sample) => {
  const counts = new Map(before.groups.map((row) => [row.url, row.count]))
  const growing = after.groups
    .map(({ url, count }) => {
      const previous = counts.get(url) ?? 0
      return { url, before: previous, after: count, delta: count - previous }
    })
    .filter((row) => row.delta > 0)
    .sort((a, b) => b.delta - a.delta)
  return { before: before.count, after: after.count, delta: after.count - before.count, growing }
}
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = (report: Report) =>
  [`Live ES modules: ${report.before} → ${report.after}`, ...report.growing.slice(0, 10).map((row) => `+${row.delta} ${row.url}`)].join(
    '\n',
  )
