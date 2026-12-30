import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

export const setFontSizes = () => {
  throw new Error('not implemented')
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const getFrameTree = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageGetFrameTree, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const createIsolatedWorld = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageGetIsolatedWorld, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const startScreencast = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageStartScreenCast, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const screencastFrameAck = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageScreencastFrameAck, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const stopScreencast = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageStopScreenCast, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const enable = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageEnable, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const disable = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageDisable, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const reload = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageReload, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {{source:string, worldName?:string}} options
 */
export const addScriptToEvaluateOnNewDocument = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageAddScriptToEvaluateOnNewDocument, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const captureScreenshot = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageCaptureScreenshot, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const close = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageClose, options)
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {{enabled:boolean}} options
 */
export const setLifecycleEventsEnabled = (rpc, options) => {
  return Invoke.invoke(rpc, DevtoolsCommandType.PageSetLifecycleEventsEnabled, options)
}
