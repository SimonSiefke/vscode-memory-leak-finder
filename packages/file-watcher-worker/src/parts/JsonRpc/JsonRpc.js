import * as JsonRpcEvent from '../JsonRpcEvent/JsonRpcEvent.js'

/**
 * @param {{ send(message: import('../JsonRpcEvent/JsonRpcEvent.js').JsonRpcEvent): void }} transport
 * @param {string} method
 * @param {...unknown} params
 */
export const send = (transport, method, ...params) => {
  const message = JsonRpcEvent.create(method, params)
  transport.send(message)
}
