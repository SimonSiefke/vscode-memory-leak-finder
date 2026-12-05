import type { Session } from '../Session/Session.ts'
import type { IdleCallbackCounts } from '../IdleCallbackTracker/IdleCallbackTracker.ts'
import * as IdleCallbackTracker from '../IdleCallbackTracker/IdleCallbackTracker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.IdleCallbackCount

export const targets = [TargetId.Browser]

export const create = (session: Session) => {
  return [session]
}

const emptyCounts: IdleCallbackCounts = {
  cancelled: 0,
  completed: 0,
  pending: 0,
  requested: 0,
}

export const start = async (session: Session): Promise<IdleCallbackCounts> => {
  await IdleCallbackTracker.start(session)
  return emptyCounts
}

export const stop = (session: Session): Promise<IdleCallbackCounts> => {
  return IdleCallbackTracker.getCounts(session)
}

export const releaseResources = async (session: Session): Promise<void> => {
  await IdleCallbackTracker.cleanup(session)
}

export const compare = (before: IdleCallbackCounts, after: IdleCallbackCounts): IdleCallbackCounts => {
  return {
    cancelled: after.cancelled - before.cancelled,
    completed: after.completed - before.completed,
    pending: after.pending - before.pending,
    requested: after.requested - before.requested,
  }
}

export const isLeak = (result: IdleCallbackCounts): boolean => {
  return result.pending > 0
}

export const summary = ({ cancelled, completed, pending, requested }: IdleCallbackCounts): string => {
  return `Idle callbacks: ${requested} requested, ${completed} completed, ${cancelled} cancelled, ${pending} pending`
}
