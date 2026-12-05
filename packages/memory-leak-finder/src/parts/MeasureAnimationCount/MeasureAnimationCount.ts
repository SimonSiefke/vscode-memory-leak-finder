import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetAnimationCount from '../GetAnimationCount/GetAnimationCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.AnimationCount
export const targets = [TargetId.Browser]
export const create = (session: Session) => [session] as const
export const start = GetAnimationCount.getAnimationCount
export const stop = GetAnimationCount.getAnimationCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
