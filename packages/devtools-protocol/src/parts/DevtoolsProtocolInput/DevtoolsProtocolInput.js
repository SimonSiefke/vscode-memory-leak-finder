import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const dispatchKeyEvent = (session, options) => Invoke.invoke(session, 'Input.dispatchKeyEvent', options)
