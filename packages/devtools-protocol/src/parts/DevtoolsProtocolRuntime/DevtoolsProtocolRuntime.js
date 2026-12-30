import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {{expression:string, contextId?:string, generatePreview?:boolean, returnByValue?:boolean, uniqueContextId?:string, allowUnsafeEvalBlockedByCSP?:boolean, arguments?:any[], awaitPromise?:boolean, replMode?:boolean, includeCommandLineAPI?:boolean, objectGroup?:any}} options
 */
export const evaluate = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeEvaluate, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {{functionDeclaration:string, objectId?:string, arguments?:any[], uniqueContextId?:string, executionContextId?:number, awaitPromise?:boolean, returnByValue?:boolean, objectGroup?:string}} options
 */
export const callFunctionOn = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeCallFunctionOn, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {{objectId: string, ownProperties?:boolean, generatePreview?:boolean, accessorPropertiesOnly?:boolean, nonIndexedPropertiesOnly?: boolean, }} options
 */
export const getProperties = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeGetProperties, options)
}

/**
 * @param {DevtoolsRpc} session
 */
export const enable = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeEnable, {})
}

/**
 * @param {DevtoolsRpc} session
 */
export const disable = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeDisable, {})
}

/**
 * @param {DevtoolsRpc} session
 */
export const runIfWaitingForDebugger = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeRunIfWaitingForDebugger, {})
}

/**
 * @param {DevtoolsRpc} session
 * @param {{prototypeObjectId:string, objectGroup?:string}} options
 */
export const queryObjects = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeQueryObjects, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {{objectGroup:string}} options
 */
export const releaseObjectGroup = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeReleaseObjectGroup, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const getHeapUsage = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeGetHeapUsage, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const globalLexicalScopeNames = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.RuntimeGlobalLexicalScopeNames, options)
}
