import type { Session } from '../Session/Session.ts'
import { getHeapSnapshot } from '../GetHeapSnapshot/GetHeapSnapshot.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

// Counts functions that close over a function, block or module context.
// The counting happens on heap snapshots in the heap snapshot worker: asking
// DevTools for the [[Scopes]] of every function needs one request per function
// (VS Code has more than 150k), which does not finish in time.

export const id = MeasureId.ClosureCount

export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]

export const create = (session: Session) => {
  return [session]
}

export const start = (session: Session): Promise<string> => {
  return getHeapSnapshot(session, 0)
}

export const stop = (session: Session): Promise<string> => {
  return getHeapSnapshot(session, 1)
}

export { compareClosureCount as compare } from '../CompareClosureCount/CompareClosureCount.ts'

export const isLeak = IsLeakCount.isLeakCount
