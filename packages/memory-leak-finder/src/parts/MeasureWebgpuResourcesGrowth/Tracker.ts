// Serialized into the inspected context. Keep all dependencies local.
/* istanbul ignore next */
export const install = (scope = globalThis as any) => {
  const device = scope.GPUDevice?.prototype
  if (!device) throw new Error('WebGPU is unavailable in this execution context')
  const resources = new Set<{ kind: string; ref: WeakRef<object>; owner: WeakRef<object> }>()
  const destroyed = new WeakSet<object>()
  const restore: (() => void)[] = []
  const wrap = (prototype: any, method: string, observe: (owner: any, result: any, args: any[]) => void) => {
    const original = prototype[method]
    if (typeof original !== 'function') return
    function wrapped(this: unknown, ...args: unknown[]) {
      const result = original.apply(this, args)
      observe(this, result, args)
      return result
    }
    prototype[method] = wrapped
    restore.push(() => {
      if (prototype[method] === wrapped) prototype[method] = original
    })
  }
  const dispose = () => {
    for (const reset of restore) reset()
    resources.clear()
  }
  try {
    for (const kind of ['Buffer', 'Texture', 'QuerySet']) {
      const prototype = scope['GPU' + kind]?.prototype
      if (!prototype) continue
      wrap(device, 'create' + kind, (owner, result) => {
        if (result) resources.add({ kind, ref: new WeakRef(result), owner: new WeakRef(owner) })
      })
      wrap(prototype, 'destroy', (resource) => destroyed.add(resource))
    }
    wrap(device, 'destroy', (owner) => destroyed.add(owner))
  } catch (error) {
    dispose()
    throw error
  }
  return {
    snapshot() {
      const counts: Record<string, number> = {}
      for (const entry of resources) {
        const resource = entry.ref.deref()
        const owner = entry.owner.deref()
        if (!resource || destroyed.has(resource) || (owner && destroyed.has(owner))) {
          resources.delete(entry)
          continue
        }
        counts[entry.kind] = (counts[entry.kind] ?? 0) + 1
      }
      return counts
    },
    dispose,
  }
}
