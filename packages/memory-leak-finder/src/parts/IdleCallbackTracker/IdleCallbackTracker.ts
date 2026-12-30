import type { Session } from '../Session/Session.ts'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

export interface IdleCallbackCounts {
  readonly cancelled: number
  readonly completed: number
  readonly pending: number
  readonly requested: number
}

const startExpression = `(() => {
  globalThis.___memoryLeakFinderIdleCallbackTracker?.dispose()

  const target = globalThis
  if (typeof target.requestIdleCallback !== 'function' || typeof target.cancelIdleCallback !== 'function') {
    throw new Error('idle-callback-count requires requestIdleCallback and cancelIdleCallback')
  }

  const originalRequestIdleCallback = target.requestIdleCallback
  const originalCancelIdleCallback = target.cancelIdleCallback
  const pendingIds = new Set()
  let requested = 0
  let completed = 0
  let cancelled = 0

  function requestIdleCallback(...args) {
    const callback = args[0]
    if (typeof callback !== 'function') {
      return originalRequestIdleCallback.apply(this, args)
    }
    let id
    const wrappedCallback = function (...callbackArgs) {
      if (pendingIds.delete(id)) {
        completed++
      }
      return callback.apply(this, callbackArgs)
    }
    id = originalRequestIdleCallback.call(this, wrappedCallback, ...args.slice(1))
    requested++
    pendingIds.add(id)
    return id
  }

  function cancelIdleCallback(...args) {
    if (pendingIds.delete(args[0])) {
      cancelled++
    }
    return originalCancelIdleCallback.apply(this, args)
  }

  target.requestIdleCallback = requestIdleCallback
  target.cancelIdleCallback = cancelIdleCallback

  globalThis.___memoryLeakFinderIdleCallbackTracker = {
    dispose() {
      if (target.requestIdleCallback === requestIdleCallback) {
        target.requestIdleCallback = originalRequestIdleCallback
      }
      if (target.cancelIdleCallback === cancelIdleCallback) {
        target.cancelIdleCallback = originalCancelIdleCallback
      }
      pendingIds.clear()
      delete globalThis.___memoryLeakFinderIdleCallbackTracker
    },
    getCounts() {
      return { cancelled, completed, pending: pendingIds.size, requested }
    },
    waitForIdle() {
      // Give callbacks that are merely waiting for the next idle period a chance to run,
      // so only callbacks that stay pending (for example self-rescheduling loops) are counted.
      return new Promise((resolve) => {
        originalRequestIdleCallback.call(target, () => resolve(undefined), { timeout: 1000 })
      })
    },
  }
})()`

const getCountsExpression = `(async () => {
  const tracker = globalThis.___memoryLeakFinderIdleCallbackTracker
  if (!tracker) {
    return { cancelled: 0, completed: 0, pending: 0, requested: 0 }
  }
  await tracker.waitForIdle()
  return tracker.getCounts()
})()`

const cleanupExpression = `(() => {
  globalThis.___memoryLeakFinderIdleCallbackTracker?.dispose()
})()`

export const start = async (session: Session): Promise<void> => {
  await DevtoolsProtocolRuntime.evaluate(session, { expression: startExpression, returnByValue: true })
}

export const getCounts = async (session: Session): Promise<IdleCallbackCounts> => {
  return DevtoolsProtocolRuntime.evaluate(session, { awaitPromise: true, expression: getCountsExpression, returnByValue: true })
}

export const cleanup = async (session: Session): Promise<void> => {
  await DevtoolsProtocolRuntime.evaluate(session, { expression: cleanupExpression, returnByValue: true })
}
