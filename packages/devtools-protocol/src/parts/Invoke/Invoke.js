import * as UnwrapDevtoolsEvaluateResult from '../UnwrapDevtoolsEvaluateResult/UnwrapDevtoolsEvaluateResult.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {string} command
 * @param {unknown} [options]
 */
export const invoke = async (session, command, options) => {
  const rawResult = await session.invoke(command, options)
  const result = UnwrapDevtoolsEvaluateResult.unwrapResult(rawResult)
  return result
}
