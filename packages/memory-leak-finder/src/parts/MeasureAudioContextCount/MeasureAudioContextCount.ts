import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetAudioContextCount from '../GetAudioContextCount/GetAudioContextCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.AudioContextCount
export const targets = [TargetId.Browser]
export const create = (session: Session) => [session] as const
export const start = GetAudioContextCount.getAudioContextCount
export const stop = GetAudioContextCount.getAudioContextCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
