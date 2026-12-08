import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetAdoptedStyleSheetCount from '../GetAdoptedStyleSheetCount/GetAdoptedStyleSheetCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.AdoptedStyleSheetCount
export const targets = [TargetId.Browser]
export const create = (session: Session) => [session] as const
export const start = GetAdoptedStyleSheetCount.getAdoptedStyleSheetCount
export const stop = GetAdoptedStyleSheetCount.getAdoptedStyleSheetCount
export const compare = CompareCount.compareCount
export const isLeak = IsLeakCount.isLeakCount
