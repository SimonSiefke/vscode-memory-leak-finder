import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const getDomCounters = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.MemoryGetDomCounters, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const getSamplingProfile = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.MemoryGetSamplingProfile, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const startSampling = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.MemoryStartSampling, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const stopSampling = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.MemoryStopSampling, options)
}
