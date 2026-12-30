import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as GetCompositorLayerCount from '../GetCompositorLayerCount/GetCompositorLayerCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

type State = GetCompositorLayerCount.CompositorLayerState

export const id = MeasureId.CompositorLayerCount

export const targets = [TargetId.Browser]

export const create = (session: Session) => [session, GetCompositorLayerCount.createState()] as const

export const start = (session: Session, state: State): Promise<number> => {
  return GetCompositorLayerCount.getCompositorLayerCount(session, state)
}

export const stop = (session: Session, state: State): Promise<number> => {
  return GetCompositorLayerCount.getCompositorLayerCount(session, state)
}

export const releaseResources = GetCompositorLayerCount.releaseResources

export const compare = CompareCount.compareCount

export const isLeak = IsLeakCount.isLeakCount
