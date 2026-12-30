// Serialized into the inspected context. Keep all dependencies local.
/* istanbul ignore next */
export const install = (scope = globalThis as any) => {
  const factory = scope.IDBFactory?.prototype
  const database = scope.IDBDatabase?.prototype
  if (!factory || !database) throw new Error('IndexedDB is unavailable')
  const open = factory.open
  const close = database.close
  const connections = new Set<WeakRef<object>>()
  const refs = new WeakMap<object, WeakRef<object>>()
  const controller = new scope.AbortController()
  function forget(this: object) {
    const ref = refs.get(this)
    if (ref) connections.delete(ref)
  }
  function connected(this: any) {
    const db = this.result
    const ref = new WeakRef<object>(db)
    refs.set(db, ref)
    connections.add(ref)
    // The close event only fires on abnormal shutdown.
    db.addEventListener('close', forget, { once: true, signal: controller.signal })
  }
  function observeOpen(this: unknown, ...args: unknown[]) {
    const request = open.apply(this, args)
    request.addEventListener('success', connected, { once: true, signal: controller.signal })
    return request
  }
  function observeClose(this: object, ...args: unknown[]) {
    const result = close.apply(this, args)
    forget.call(this)
    return result
  }
  const dispose = () => {
    controller.abort()
    if (factory.open === observeOpen) factory.open = open
    if (database.close === observeClose) database.close = close
    connections.clear()
  }
  try {
    factory.open = observeOpen
    database.close = observeClose
  } catch (error) {
    dispose()
    throw error
  }
  return {
    snapshot() {
      for (const ref of connections) if (!ref.deref()) connections.delete(ref)
      return { openConnections: connections.size }
    },
    dispose,
  }
}
