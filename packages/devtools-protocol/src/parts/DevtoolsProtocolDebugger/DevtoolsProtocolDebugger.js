import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import { DevtoolsProtocolError } from '../DevtoolsProtocolError/DevtoolsProtocolError.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */
/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsSuccessResponse} DevtoolsSuccessResponse */

/**
 * @param {DevtoolsRpc} rpc
 */
export const enable = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerEnable)
  return /** @type {DevtoolsSuccessResponse} */ (rawResult).result.debuggerId
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const disable = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerDisable)
  return rawResult
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const pause = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerPause)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const resume = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerResume)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const stepInto = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerStepInto)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const stepOver = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerStepOver)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 */
export const stepOut = async (rpc) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerStepOut)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {object} [options]
 */
export const setPauseOnExceptions = async (rpc, options) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerSetPauseOnExceptions, options)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
}

/**
 * @param {DevtoolsRpc} rpc
 * @param {{callFrameId:string, expression:string, generatePreview?:boolean, includeCommandLineAPI?:boolean}} params
 */
export const evaluateOnCallFrame = async (rpc, params) => {
  const rawResult = await rpc.invoke(DevtoolsCommandType.DebuggerEvaluateOnCallFrame, params)
  if ('error' in rawResult) {
    throw new DevtoolsProtocolError(rawResult.error.message)
  }
  if ('exceptionDetails' in rawResult.result) {
    throw new DevtoolsProtocolError(rawResult.result.exceptionDetails.exception.description)
  }
  return rawResult
}
