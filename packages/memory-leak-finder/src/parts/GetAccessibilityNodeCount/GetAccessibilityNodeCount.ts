import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolAccessibility } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

interface FullAxTree {
  readonly nodes?: readonly unknown[]
}

// Counts every node of the main frame's accessibility tree, including nodes
// marked as ignored: Blink still creates and retains an AXObject for them, so
// they grow when leaked DOM stays attached, even when hidden from assistive
// technology. Iframes (e.g. webviews) are not included.
export const getAccessibilityNodeCount = async (session: Session): Promise<number> => {
  const result: FullAxTree = await DevtoolsProtocolAccessibility.getFullAXTree(session, {})
  if (!result || !Array.isArray(result.nodes)) {
    throw new Error('Accessibility.getFullAXTree returned no nodes')
  }
  return result.nodes.length
}
