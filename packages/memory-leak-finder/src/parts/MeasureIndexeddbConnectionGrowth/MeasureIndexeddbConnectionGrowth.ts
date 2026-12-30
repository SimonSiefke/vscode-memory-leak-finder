import { createResourceGrowthMeasure } from '../CreateResourceGrowthMeasure/CreateResourceGrowthMeasure.ts'
import { install } from './Tracker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.IndexeddbConnectionGrowth
export const targets = [TargetId.Browser, TargetId.Worker]
export const create = (session: Session) => [session] as const

export const { prepare, start, stop, compare, isLeak, summary, releaseResources } = createResourceGrowthMeasure(id, install)
