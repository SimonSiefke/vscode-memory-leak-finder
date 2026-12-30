import type { Session } from '../Session/Session.ts'
import * as CompareCount from '../CompareCount/CompareCount.ts'
import { DevtoolsProtocolAccessibility } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as GetAccessibilityNodeCount from '../GetAccessibilityNodeCount/GetAccessibilityNodeCount.ts'
import * as IsLeakCount from '../IsLeakCount/IsLeakCount.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.AccessibilityNodeCount

export const targets = [TargetId.Browser]

export const create = (session: Session) => [session] as const

// Enabling the Accessibility domain makes Blink build and maintain its
// accessibility tree, which changes the page itself. Keep it enabled from
// start() until releaseResources() so that both readings are taken under the
// same conditions.
export const start = async (session: Session): Promise<number> => {
  await DevtoolsProtocolAccessibility.enable(session, {})
  return GetAccessibilityNodeCount.getAccessibilityNodeCount(session)
}

export const stop = GetAccessibilityNodeCount.getAccessibilityNodeCount

export const releaseResources = async (session: Session): Promise<void> => {
  await DevtoolsProtocolAccessibility.disable(session, {})
}

export const compare = CompareCount.compareCount

export const isLeak = IsLeakCount.isLeakCount
