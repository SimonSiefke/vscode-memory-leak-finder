import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import { DevtoolsProtocolError } from '../DevtoolsProtocolError/DevtoolsProtocolError.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const addRule = async (rpc, options) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.CssAddRule, options)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const enable = async (rpc, options) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.CssEnable, options)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const disable = async (rpc, options) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.CssDisable, options)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}
