import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const enable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.ProfilerEnable, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const start = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.ProfilerStart, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const stop = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.ProfilerStop, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const disable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.ProfilerDisable, options)
}
