import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetRequireCacheCount from '../GetRequireCacheCount/GetRequireCacheCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.RequireCacheCount
export const targets = [TargetId.Node]
export const create = (session: Session) => [session] as const
export const start = GetRequireCacheCount.getRequireCacheCount
export const stop = GetRequireCacheCount.getRequireCacheCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
