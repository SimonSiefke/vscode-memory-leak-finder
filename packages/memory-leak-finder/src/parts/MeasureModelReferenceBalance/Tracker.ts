// Serialized into the workbench, so the tracker must be self-contained.
/* istanbul ignore next */
export const install = async (prototype?: any) => {
  const realm = globalThis as any
  if (!prototype) {
    try {
      const url = new URL('vs/base/common/lifecycle.js', realm._VSCODE_FILE_ROOT)
      prototype = (await import(url.href)).ReferenceCollection.prototype
    } catch {}
  }
  const acquire = prototype?.acquire
  if (typeof acquire !== 'function') {
    const reason = 'model-reference-balance requires an unbundled VS Code development renderer'
    return { available: false, reason, snapshot: () => ({ available: false, reason, rows: [], metrics: {} }), dispose() {} }
  }
  const live = new Map<number, { name: string; resource: string; location: string; acquiredRun: number; time: number }>()
  const samples: number[] = []
  let acquired = 0
  let released = 0
  let peak = 0
  let active = true
  const tracked = function (this: any, key: string, ...args: unknown[]) {
    const ref = acquire.call(this, key, ...args)
    if (!active || this.constructor.name !== 'ResourceModelCollection') return ref
    const id = ++acquired
    const location =
      (new Error().stack?.match(/(?:vscode-file|file):\/\/[^\n()]+\.js:\d+:\d+/g) ?? []).find(
        (url) => !/\/(lifecycle|textModelResolverService)\.js:/.test(url),
      ) ?? 'unknown'
    const resource = key.split(/[?#]/, 1)[0].split('/').at(-1) || '(unnamed)'
    live.set(id, { name: resource, resource, location, acquiredRun: samples.length + 1, time: performance.now() })
    peak = Math.max(peak, live.size)
    const dispose = ref.dispose
    ref.dispose = function (this: unknown, ...params: unknown[]) {
      if (live.delete(id)) released++
      return dispose.apply(this, params)
    }
    return ref
  }
  prototype.acquire = tracked
  return {
    available: true,
    checkpoint: () => {
      samples.push(live.size)
    },
    snapshot() {
      const now = performance.now()
      return {
        available: true,
        metrics: { acquired, released, outstanding: live.size, peak },
        samples: [...samples],
        rows: Array.from(live, ([id, { time, ...entry }]) => ({ ...entry, id, count: 1, durationMs: now - time })),
      }
    },
    dispose() {
      active = false
      if (prototype.acquire === tracked) prototype.acquire = acquire
      live.clear()
    },
  }
}
