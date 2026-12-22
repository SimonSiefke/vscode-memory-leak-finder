import type { Session } from '../Session/Session.ts'
import type { TargetsArray } from '../TargetId/TargetId.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import * as ReleaseObjectGroup from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'

export interface CountMeasureOptions {
  readonly getCount: (session: Session, objectGroup: string) => Promise<number>
  readonly id: string
  readonly targets: TargetsArray
}

/**
 * Creates a measure that compares a single number before and after a test and
 * reports a leak when it grew. Remote objects which `getCount` allocates in the
 * given object group are released once the measure is done.
 */
export const createCountMeasure = ({ getCount, id, targets }: CountMeasureOptions) => {
  return {
    compare: CompareCount.compareCount,
    create(session: Session): readonly [Session, string] {
      return [session, ObjectGroupId.create()]
    },
    id,
    isLeak: IsLeakCount.isLeakCount,
    async releaseResources(session: Session, objectGroup: string): Promise<void> {
      // The objects are gone together with the connection. Trying to release them
      // would replace the error that explains why the measure failed.
      if (session.connectionClosed?.()) {
        return
      }
      await ReleaseObjectGroup.releaseObjectGroup(session, objectGroup)
    },
    start(session: Session, objectGroup: string): Promise<number> {
      return getCount(session, objectGroup)
    },
    stop(session: Session, objectGroup: string): Promise<number> {
      return getCount(session, objectGroup)
    },
    targets,
  }
}
