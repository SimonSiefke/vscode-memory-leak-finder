import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

// Runs in the inspected Node.js target. `require` is not in scope for Runtime.evaluate,
// so try `process.getBuiltinModule('module')` (works for ESM entry points such as the
// VS Code main process), then `process.mainModule` (CommonJS entry points), then the
// inspector command line API `require` (enabled via includeCommandLineAPI).
// Only the CommonJS cache is covered; the ESM loader cache is internal to Node.js.
export const expression = `(() => {
  const isCache = (value) => typeof value === 'object' && value !== null
  const getCache = () => {
    try {
      const Module = globalThis.process?.getBuiltinModule?.('module')
      if (isCache(Module?._cache)) {
        return Module._cache
      }
    } catch {}
    try {
      const cache = globalThis.process?.mainModule?.constructor?._cache
      if (isCache(cache)) {
        return cache
      }
    } catch {}
    try {
      if (typeof require === 'function') {
        if (isCache(require.cache)) {
          return require.cache
        }
        const Module = require('module')
        if (isCache(Module?._cache)) {
          return Module._cache
        }
      }
    } catch {}
    return undefined
  }
  try {
    const cache = getCache()
    return cache ? Object.keys(cache).length : 0
  } catch {
    return 0
  }
})()`

export const getRequireCacheCount = async (session: Session): Promise<number> => {
  const value = await DevtoolsProtocolRuntime.evaluate(session, {
    expression,
    includeCommandLineAPI: true,
    returnByValue: true,
  })
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
