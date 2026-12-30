import type { Agent } from 'node:http'
import { sampleInstances } from '../SampleInstances/SampleInstances.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.HttpAgentQueueGrowth
export const targets = [TargetId.Node]
export const create = (session: Session) => [session] as const

// Agent keys can include TLS credentials. Only return aggregate queue sizes.
export function sample(this: Agent[]) {
  let agents = 0
  let queues = 0
  let queued = 0
  let destroyed = 0
  let largestQueue = 0
  for (const agent of this) {
    if (!agent.requests) continue
    let busy = false
    for (const requests of Object.values(agent.requests)) {
      if (!requests?.length) continue
      busy = true
      queues++
      largestQueue = Math.max(largestQueue, requests.length)
      queued += requests.length
      for (const request of requests) if (request.destroyed) destroyed++
    }
    if (busy) agents++
  }
  return { agents, queues, queued, destroyed, largestQueue }
}

export const start = (session: Session) => sampleInstances(session, "process.getBuiltinModule('node:http').Agent.prototype", sample)

export const stop = start
type Sample = Awaited<ReturnType<typeof start>>
export const compare = (before: Sample, after: Sample) => ({ before, after, delta: after.queued - before.queued })
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = ({ before, after, delta }: Report) =>
  `Queued HTTP requests: ${before.queued} → ${after.queued} (delta ${delta}), destroyed ${before.destroyed} → ${after.destroyed}, largest queue ${after.largestQueue}`
