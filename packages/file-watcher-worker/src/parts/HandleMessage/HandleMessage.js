import * as FileWatcherCommandType from '../FileWatcherCommandType/FileWatcherCommandType.js'
import * as WatchFile from '../WatchFile/WatchFile.js'
import * as WatchFolder from '../WatchFolder/WatchFolder.js'

/**
 * @typedef {object} FileWatcherRequest
 * @property {string} method
 * @property {readonly [path: string]} params
 */

/**
 * @typedef {(path: string, callback: (message: import('../JsonRpcEvent/JsonRpcEvent.js').JsonRpcEvent) => void) => void | Promise<void>} FileWatcherCommand
 */

/**
 * @param {string} method
 * @returns {FileWatcherCommand}
 */
export const getFn = (method) => {
  switch (method) {
    case FileWatcherCommandType.WatchFile:
      return WatchFile.watchFile
    case FileWatcherCommandType.WatchFolder:
      return WatchFolder.watchFolder
    default:
      throw new Error(`unexpected method ${method}`)
  }
}
