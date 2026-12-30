import * as IpcChildType from '../IpcChildType/IpcChildType.js'

/**
 * @typedef {object} Ipc
 * @property {(message: unknown) => void} send
 * @property {(event: string, listener: (message: import('../HandleMessage/HandleMessage.js').FileWatcherRequest) => void) => void} on
 * @property {() => void} dispose
 */

/**
 * The raw handle returned by `create` is only ever passed back to the same module's `wrap`.
 * @typedef {{ create(): unknown, wrap(rawIpc: unknown): Ipc }} IpcChildModule
 */

/**
 * @param {number} method
 * @returns {Promise<IpcChildModule>}
 */
const getModule = (method) => {
  switch (method) {
    case IpcChildType.NodeForkedProcess:
      return import('../IpcChildWithNodeForkedProcess/IpcChildWithNodeForkedProcess.js')
    case IpcChildType.NodeWorkerThread:
      return import('../IpcChildWithNodeWorkerThread/IpcChildWithNodeWorkerThread.js')
    default:
      throw new Error('unexpected ipc type')
  }
}

/**
 * @param {{ readonly method: number }} options
 * @returns {Promise<Ipc>}
 */
export const listen = async ({ method }) => {
  const module = await getModule(method)
  const rawIpc = module.create()
  const ipc = module.wrap(rawIpc)
  return ipc
}
