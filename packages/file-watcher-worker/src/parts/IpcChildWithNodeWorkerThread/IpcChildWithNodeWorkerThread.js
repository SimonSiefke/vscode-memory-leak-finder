import { parentPort } from 'node:worker_threads'
import { IpcError } from '../IpcError/IpcError.js'

/** @returns {import('node:worker_threads').MessagePort} */
export const create = () => {
  if (!parentPort) {
    throw new IpcError('parentPort is required')
  }
  parentPort.postMessage('ready')
  return parentPort
}

/**
 * @param {import('node:worker_threads').MessagePort} parentPort
 * @returns {import('../IpcChild/IpcChild.js').Ipc}
 */
export const wrap = (parentPort) => {
  return {
    send(message) {
      parentPort.postMessage(message)
    },
    on(event, listener) {
      switch (event) {
        case 'message':
          parentPort.on('message', listener)
          break
        default:
          throw new Error('unknown event listener type')
      }
    },
    dispose() {
      parentPort.removeAllListeners('message')
    },
  }
}
