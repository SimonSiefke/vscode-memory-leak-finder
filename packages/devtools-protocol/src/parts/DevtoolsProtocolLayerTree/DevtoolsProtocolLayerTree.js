import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const enable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.LayerTreeEnable, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const disable = (session, options = {}) => {
  return Invoke.invoke(session, DevtoolsCommandType.LayerTreeDisable, options)
}
