import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

// document.getAnimations() returns CSS animations, CSS transitions and element.animate()
// animations whose targets are in the document, including targets inside shadow trees.
export const getAnimationCount = async (session: Session): Promise<number> => {
  const count = await DevtoolsProtocolRuntime.evaluate(session, {
    expression: `(() => {
  if (typeof document === 'undefined' || !document || typeof document.getAnimations !== 'function') {
    return 0
  }
  return document.getAnimations().length
})()`,
    returnByValue: true,
  })
  if (!Number.isInteger(count) || count < 0) {
    throw new Error('Invalid animation count')
  }
  return count
}
