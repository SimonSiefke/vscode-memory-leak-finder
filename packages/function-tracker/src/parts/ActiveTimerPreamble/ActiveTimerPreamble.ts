export const activeTimerPreamble = `(() => {
  if (typeof globalThis.___memoryLeakFinderGetActiveTimerCounts === 'function') {
    return
  }
  const timeouts = new Set()
  const intervals = new Set()
  const originalSetTimeout = globalThis.setTimeout
  const originalSetInterval = globalThis.setInterval
  const originalClearTimeout = globalThis.clearTimeout
  const originalClearInterval = globalThis.clearInterval
  // Node.js (extension host) returns Timeout objects instead of numeric handles and rejects string callbacks.
  const isNode = typeof process !== 'undefined' && process?.release?.name === 'node'
  const patchedTimerPrototypes = new WeakSet()

  // Timeout#close() clears through Node's internal clearTimeout, bypassing the global one.
  const patchTimerClose = (id) => {
    if (typeof id !== 'object' || id === null) {
      return
    }
    const prototype = Object.getPrototypeOf(id)
    if (!prototype || patchedTimerPrototypes.has(prototype) || typeof prototype.close !== 'function') {
      return
    }
    patchedTimerPrototypes.add(prototype)
    const originalClose = prototype.close
    prototype.close = function(...args) {
      timeouts.delete(this)
      intervals.delete(this)
      return Reflect.apply(originalClose, this, args)
    }
  }

  // Keep own properties such as Node's util.promisify.custom symbol on the wrappers.
  const wrap = (original, wrapper) => {
    for (const key of Reflect.ownKeys(original)) {
      if (key === 'length' || key === 'name' || key === 'prototype') {
        continue
      }
      const descriptor = Object.getOwnPropertyDescriptor(original, key)
      if (descriptor) {
        Object.defineProperty(wrapper, key, descriptor)
      }
    }
    return wrapper
  }

  globalThis.setTimeout = wrap(originalSetTimeout, function(callback, delay, ...args) {
    if (isNode && typeof callback !== 'function') {
      return Reflect.apply(originalSetTimeout, this, [callback, delay, ...args])
    }
    // String handlers execute in the global scope, like native browser timers.
    const handler = typeof callback === 'function' ? callback : String(callback)
    let id
    id = Reflect.apply(originalSetTimeout, this, [function(...callbackArgs) {
      timeouts.delete(id)
      if (typeof handler === 'function') {
        return Reflect.apply(handler, this, callbackArgs)
      }
      return globalThis.eval(handler)
    }, delay, ...args])
    timeouts.add(id)
    patchTimerClose(id)
    return id
  })

  globalThis.setInterval = wrap(originalSetInterval, function(...args) {
    const id = Reflect.apply(originalSetInterval, this, args)
    intervals.add(id)
    patchTimerClose(id)
    return id
  })

  const deleteObjectHandle = (set, handle) => {
    for (const timer of set) {
      if (typeof timer === 'object' && timer !== null && Number(timer) === handle) {
        set.delete(timer)
      }
    }
  }

  const clear = (original, receiver, id) => {
    if (typeof id === 'object' && id !== null) {
      timeouts.delete(id)
      intervals.delete(id)
      return Reflect.apply(original, receiver, [id])
    }
    // Browser timer handles are Web IDL longs; both clear APIs accept either kind.
    const handle = id | 0
    const result = Reflect.apply(original, receiver, [isNode ? id : handle])
    timeouts.delete(handle)
    intervals.delete(handle)
    if (isNode) {
      // Node accepts the primitive id of a Timeout object as well.
      deleteObjectHandle(timeouts, handle)
      deleteObjectHandle(intervals, handle)
    }
    return result
  }
  globalThis.clearTimeout = wrap(originalClearTimeout, function(id) {
    return clear(originalClearTimeout, this, id)
  })
  globalThis.clearInterval = wrap(originalClearInterval, function(id) {
    return clear(originalClearInterval, this, id)
  })
  globalThis.___memoryLeakFinderGetActiveTimerCounts = () => ({
    timeouts: timeouts.size,
    intervals: intervals.size,
  })
})();`
