import * as LinuxSpecificMeasures from '../LinuxSpecificMeasures/LinuxSpecificMeasures.ts'
import type { Dynamic } from '../Types/Types.ts'

// Live measure state (child processes, open file descriptors) stays in this worker,
// keyed by a session id chosen by the main process.

interface Session {
  readonly measure: LinuxSpecificMeasures.LinuxSpecificMeasure
  readonly args: readonly Dynamic[]
}

const sessions = new Map<string, Session>()

const getSession = (sessionId: string): Session => {
  const session = sessions.get(sessionId)
  if (!session) {
    throw new Error(`Linux specific measure session not found: ${sessionId}`)
  }
  return session
}

export const create = (sessionId: string, name: string, options: Dynamic): void => {
  if (sessions.has(sessionId)) {
    throw new Error(`Linux specific measure session already exists: ${sessionId}`)
  }
  const measure = LinuxSpecificMeasures.getMeasure(name)
  sessions.set(sessionId, { args: measure.create(options), measure })
}

export const start = (sessionId: string, extraArgs: readonly Dynamic[] = []): Promise<Dynamic> => {
  const { args, measure } = getSession(sessionId)
  return measure.start(...args, ...extraArgs)
}

export const stop = (sessionId: string): Promise<Dynamic> => {
  const { args, measure } = getSession(sessionId)
  return measure.stop(...args)
}

/**
 * Releases the session and returns the serializable state that compare still needs.
 */
export const releaseResources = async (sessionId: string): Promise<Dynamic> => {
  const session = sessions.get(sessionId)
  if (!session) {
    return null
  }
  sessions.delete(sessionId)
  const { args, measure } = session
  await measure.releaseResources?.(...args)
  return measure.getCompareState ? measure.getCompareState(...args) : null
}

export const compare = async (
  name: string,
  before: Dynamic,
  after: Dynamic,
  compareState: Dynamic,
): Promise<{ readonly result: Dynamic; readonly isLeak: boolean; readonly summary: Dynamic }> => {
  const measure = LinuxSpecificMeasures.getMeasure(name)
  const result = await measure.compare(before, after, undefined, compareState ?? undefined)
  return {
    isLeak: measure.isLeak ? measure.isLeak(result) === true : false,
    result,
    summary: measure.summary ? measure.summary(result) : undefined,
  }
}
