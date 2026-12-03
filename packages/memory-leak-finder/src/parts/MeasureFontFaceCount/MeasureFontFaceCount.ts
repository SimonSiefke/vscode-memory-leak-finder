import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetFontFaceCount from '../GetFontFaceCount/GetFontFaceCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.FontFaceCount
export const targets = [TargetId.Browser, TargetId.Worker]
export const create = (session: Session) => [session] as const
export const start = GetFontFaceCount.getFontFaceCount
export const stop = GetFontFaceCount.getFontFaceCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
