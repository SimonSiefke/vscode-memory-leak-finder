import { IpcError } from '../IpcError/IpcError.js'

/**
 * @typedef {NodeJS.Process & { send: NonNullable<NodeJS.Process['send']> }} ForkedProcess
 */

/**
 * @param {NodeJS.Process} process
 * @returns {process is ForkedProcess}
 */
const hasSend = (process) => {
  return Boolean(process.send)
}

/** @returns {ForkedProcess} */
export const create = () => {
  if (!hasSend(process)) {
    throw new IpcError('process.send is not available')
  }
  return process
}

/**
 * @param {ForkedProcess} process
 * @returns {import('../IpcChild/IpcChild.js').Ipc}
 */
export const wrap = (process) => {
  return {
    send(message) {
      process.send(message)
    },
    on(event, listener) {
      switch (event) {
        case 'message':
          process.on('message', listener)
          break
        default:
          throw new Error('unknown event listener type')
      }
    },
    dispose() {
      process.removeAllListeners('message')
    },
  }
}
