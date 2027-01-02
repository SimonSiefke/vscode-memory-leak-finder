import { Session } from 'node:inspector/promises'
import { releaseSourceMaps } from '../../src/parts/ReleaseSourceMaps/ReleaseSourceMaps.ts'

const mode = process.argv[2]

// like extensionHostMain.ts in VS Code
const installVscodeHandler = () => {
  const defaultHandler = (/** @type {Error} */ error) => `default ${error.message}`
  /** @type {(error: Error, stack: any) => any} */
  let current = defaultHandler
  Object.defineProperty(Error, 'prepareStackTrace', {
    get: () => current,
    set(v) {
      if (!v) {
        current = defaultHandler
        return
      }
      current = function (error, stack) {
        defaultHandler(error)
        return v.call(Error, error, stack)
      }
    },
  })
}

// like source-map-support
const installSourceMapSupport = () => {
  /** @type {Record<string, any>} */
  const sourceMapCache = {}
  /** @type {Record<string, any>} */
  const fileContentsCache = {}
  let loads = 0
  const wrapCallSite = () => {
    if (!sourceMapCache['extension.js']) {
      loads++
      fileContentsCache['extension.js'] = 'content'
      sourceMapCache['extension.js'] = { map: {} }
    }
  }
  Error.prepareStackTrace = (error) => {
    wrapCallSite()
    return `mapped ${error.message}`
  }
  return () => ({ files: Object.keys(fileContentsCache).length, loads, maps: Object.keys(sourceMapCache).length })
}

if (mode !== 'plain') {
  installVscodeHandler()
}
const getState = mode === 'source-maps' ? installSourceMapSupport() : () => undefined
const before = { stack: new Error('a').stack?.split('\n')[0], state: getState() }
const inspector = new Session()
inspector.connect()
const session = /** @type {any} */ ({
  /** @param {any} method @param {any} params */
  invoke: async (method, params) => ({ result: await inspector.post(method, params) }),
})
await releaseSourceMaps(session)
await releaseSourceMaps(session)
const after = { stack: new Error('b').stack?.split('\n')[0], state: getState() }
inspector.disconnect()
process.stdout.write(JSON.stringify({ after, before }))
