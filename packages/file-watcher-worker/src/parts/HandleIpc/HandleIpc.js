import * as HandleMessage from '../HandleMessage/HandleMessage.js'

/** @param {import('../IpcChild/IpcChild.js').Ipc} ipc */
export const handleIpc = async (ipc) => {
  /** @param {import('../JsonRpcEvent/JsonRpcEvent.js').JsonRpcEvent} message */
  const callback = (message) => {
    ipc.send(message)
  }
  /** @param {import('../HandleMessage/HandleMessage.js').FileWatcherRequest} message */
  const handleMessage = async (message) => {
    const { method, params } = message
    const fn = HandleMessage.getFn(method)
    fn(...params, callback)
  }
  ipc.on('message', handleMessage)
}
