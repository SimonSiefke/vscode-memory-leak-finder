import * as CreateCountMeasure from '../CreateCountMeasure/CreateCountMeasure.ts'
import * as GetActiveIntervalCount from '../GetActiveIntervalCount/GetActiveIntervalCount.ts'
import { installActiveTimerTracking } from '../InstallActiveTimerTracking/InstallActiveTimerTracking.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

const measure = CreateCountMeasure.createCountMeasure({
  getCount: GetActiveIntervalCount.getActiveIntervalCount,
  id: MeasureId.ActiveIntervalCount,
  targets: [TargetId.Browser, TargetId.Node],
})

export const { compare, create, id, isLeak, releaseResources, stop, targets } = measure

export const prepare = (session: Session): Promise<void> => installActiveTimerTracking(session)

export const start = async (session: Session, objectGroup: string): Promise<number> => {
  await prepare(session)
  return measure.start(session, objectGroup)
}
