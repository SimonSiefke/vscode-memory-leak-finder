import * as JsonRpcVersion from '../JsonRpcVersion/JsonRpcVersion.js'

/**
 * @typedef {object} JsonRpcEvent
 * @property {string} jsonrpc
 * @property {string} method
 * @property {readonly unknown[]} params
 */

/**
 * @param {string} method
 * @param {readonly unknown[]} params
 * @returns {JsonRpcEvent}
 */
export const create = (method, params) => {
  return {
    jsonrpc: JsonRpcVersion.Two,
    method,
    params,
  }
}
