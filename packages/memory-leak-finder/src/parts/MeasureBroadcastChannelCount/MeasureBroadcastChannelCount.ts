import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetBroadcastChannelCount from '../GetBroadcastChannelCount/GetBroadcastChannelCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.BroadcastChannelCount
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]
export const create = (session: Session) => [session] as const
export const start = GetBroadcastChannelCount.getBroadcastChannelCount
export const stop = GetBroadcastChannelCount.getBroadcastChannelCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
