import { sampleInstances } from '../SampleInstances/SampleInstances.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.FetchBodySurvivors
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]
export const create = (session: Session) => [session] as const

// Count each unread response body once, including clones with their own stream.
// Reading the state must never lock, consume or cancel a stream.
export function sample(this: Response[]) {
  let unread = 0
  let locked = 0
  const bodies = new Set()
  for (const response of this) {
    if (response.bodyUsed) continue
    const body = response.body
    if (!body || bodies.has(body)) continue
    bodies.add(body)
    unread++
    if (body.locked) locked++
  }
  return { unread, locked }
}

export const start = (session: Session) => sampleInstances(session, 'Response.prototype', sample)

export const stop = start
type Sample = Awaited<ReturnType<typeof start>>
export const compare = (before: Sample, after: Sample) => ({ before, after, delta: after.unread - before.unread })
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = ({ before, after, delta }: Report) =>
  `Unread response bodies: ${before.unread} → ${after.unread} (delta ${delta}), locked ${before.locked} → ${after.locked}`
