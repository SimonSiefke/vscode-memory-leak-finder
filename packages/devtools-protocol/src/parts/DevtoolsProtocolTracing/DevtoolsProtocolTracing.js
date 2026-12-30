import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const start = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.TracingStart, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const end = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.TracingEnd, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const requestMemoryDump = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.TracingRequestMemoryDump, options)
}
