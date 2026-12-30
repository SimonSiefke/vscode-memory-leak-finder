// Serialized into the inspected context. Keep all dependencies local.
/* istanbul ignore next */
export const install = (scope = globalThis as any) => {
  const request = scope.requestAnimationFrame
  const cancel = scope.cancelAnimationFrame
  if (typeof request !== 'function' || typeof cancel !== 'function') throw new Error('Animation frames are unavailable')
  const pending = new Set<number>()
  function schedule(this: unknown, callback: Function) {
    if (typeof callback !== 'function') return request.call(this, callback)
    const handle = request.call(this, function (this: unknown, timestamp: number) {
      pending.delete(handle)
      return callback.call(this, timestamp)
    })
    pending.add(handle)
    return handle
  }
  function unschedule(this: unknown, handle: number) {
    const result = cancel.call(this, handle)
    pending.delete(handle >>> 0)
    return result
  }
  const dispose = () => {
    if (scope.requestAnimationFrame === schedule) scope.requestAnimationFrame = request
    if (scope.cancelAnimationFrame === unschedule) scope.cancelAnimationFrame = cancel
    pending.clear()
  }
  try {
    scope.requestAnimationFrame = schedule
    scope.cancelAnimationFrame = unschedule
  } catch (error) {
    dispose()
    throw error
  }
  return { snapshot: () => ({ pendingFrames: pending.size }), dispose }
}
