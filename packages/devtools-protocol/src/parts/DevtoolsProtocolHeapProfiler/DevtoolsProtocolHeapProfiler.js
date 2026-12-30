import * as DevtoolsCommandType from '../DevtoolsCommandType/DevtoolsCommandType.js'
import * as Invoke from '../Invoke/Invoke.js'

/** @typedef {import('../DevtoolsRpc/DevtoolsRpc.js').DevtoolsRpc} DevtoolsRpc */

/**
 * @param {DevtoolsRpc} session
 * @param {{exposeInternals?:boolean, reportProgress?:boolean}} options
 */
export const takeHeapSnapshot = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerTakeHeapSnapshot, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const disable = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerDisable, options)
}

/**
 * @param {DevtoolsRpc} session
 */
export const enable = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerEnable, {})
}

/**
 * @param {DevtoolsRpc} session
 */
export const collectGarbage = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerCollectGarbage, {})
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const getHeapObjectId = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerGetHeapObjectId, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const getObjectByHeapObjectId = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerGetObjectByHeapObjectId, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const startTrackingHeapObjects = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerStartTrackingHeapObjects, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {object} [options]
 */
export const stopTrackingHeapObjects = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerStopTrackingHeapObjects, options)
}

/**
 * @param {DevtoolsRpc} session
 * @param {{samplingInterval?:number, includeObjectsCollectedByMajorGC?:boolean, includeObjectsCollectedByMinorGC?:boolean}} options
 */
export const startSampling = (session, options) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerStartSampling, options)
}

/**
 * @param {DevtoolsRpc} session
 */
export const getSamplingProfile = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerGetSamplingProfile, {})
}

/**
 * @param {DevtoolsRpc} session
 */
export const stopSampling = (session) => {
  return Invoke.invoke(session, DevtoolsCommandType.HeapProfilerStopSampling, {})
}
