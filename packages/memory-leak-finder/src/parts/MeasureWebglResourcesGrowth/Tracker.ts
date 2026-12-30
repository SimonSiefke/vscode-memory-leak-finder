// Serialized into the inspected context. Keep all dependencies local.
/* istanbul ignore next */
export const install = (scope = globalThis as any) => {
  const prototypes = [scope.WebGLRenderingContext?.prototype, scope.WebGL2RenderingContext?.prototype].filter(Boolean)
  if (!prototypes.length) throw new Error('WebGL is unavailable')
  const kinds = [
    'Buffer',
    'Texture',
    'Framebuffer',
    'Renderbuffer',
    'Shader',
    'Program',
    'VertexArray',
    'Query',
    'Sampler',
    'TransformFeedback',
  ]
  const resources = new Set<{ kind: string; ref: WeakRef<object>; context: WeakRef<any> }>()
  const owners = new WeakMap<object, WeakRef<object>>()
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
    for (const prototype of prototypes) {
      for (const kind of kinds) {
        wrap(prototype, 'create' + kind, (context, result) => {
          if (!result) return
          const owner = new WeakRef(context)
          owners.set(result, owner)
          resources.add({ kind, ref: new WeakRef(result), context: owner })
        })
        wrap(prototype, 'delete' + kind, (context, _result, [resource]) => {
          // WebGL ignores deletion from a different context.
          if (owners.get(resource)?.deref() === context) owners.delete(resource)
        })
      }
    }
  } catch (error) {
    dispose()
    throw error
  }
  return {
    snapshot() {
      const counts: Record<string, number> = {}
      for (const entry of resources) {
        const resource = entry.ref.deref()
        const context = entry.context.deref()
        if (!resource || !owners.has(resource) || !context || context.isContextLost()) {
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
