// Serialized into the Electron main process. Do not retain WebContents through the tracker.
/* istanbul ignore next */
export const install = (
  electron = (globalThis as any)._____electron,
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
) => {
  const { app, webContents } = electron ?? {}
  if (typeof app?.on !== 'function' || typeof webContents?.getAllWebContents !== 'function') {
    const reason = 'web-contents-survivors requires the Electron main process (--measure-node)'
    return { available: false, reason, dispose() {}, snapshot: () => ({ available: false, reason, metrics: {}, rows: [] }) }
  }
  const baseline = new Set<number>(webContents.getAllWebContents().map((c: any) => c.id))
  type RecordEntry = {
    id: number
    name: string
    ownerWindowId: number | null
    run: number
    created: number
    destroyed?: number
    ignored: boolean
  }
  const records = new Map<number, RecordEntry>()
  const listeners = new Map<number, { ref: WeakRef<any>; listener: () => void }>()
  const samples: number[] = []
  const inspect = (entry: RecordEntry, c: any) => {
    if (c.isDestroyed()) return
    entry.name = c.getType()
    entry.ownerWindowId = c.getOwnerBrowserWindow()?.id ?? null
    if (entry.name === 'devtools' || /^(chrome-)?devtools:/.test(c.getURL())) entry.ignored = true
  }
  const subscribe = (entry: RecordEntry) => () => {
    entry.destroyed = performance.now()
    listeners.delete(entry.id)
  }
  const created = (_event: unknown, c: any) => {
    if (c.isDestroyed() || baseline.has(c.id) || records.has(c.id)) return
    const entry: RecordEntry = {
      id: c.id,
      name: 'unknown',
      ownerWindowId: null,
      run: samples.length + 1,
      created: performance.now(),
      ignored: false,
    }
    inspect(entry, c)
    records.set(entry.id, entry)
    const listener = subscribe(entry)
    listeners.set(entry.id, { ref: new WeakRef(c), listener })
    c.once('destroyed', listener)
  }
  const read = () => {
    const live = new Set<number>()
    for (const c of webContents.getAllWebContents()) {
      if (c.isDestroyed()) continue
      const entry = records.get(c.id)
      if (!entry) continue
      inspect(entry, c)
      if (!entry.ignored) live.add(entry.id)
    }
    return live
  }
  app.on('web-contents-created', created)
  let first = new Set<number>()
  return {
    available: true,
    checkpoint() {
      samples.push(read().size)
    },
    async settle() {
      await wait(250)
      first = read()
      await wait(750)
    },
    snapshot() {
      const last = read()
      const now = performance.now()
      const entries = Array.from(records.values()).filter((e) => !e.ignored)
      const rows = entries.map((e) => ({
        id: e.id,
        name: e.name,
        ownerWindowId: e.ownerWindowId,
        createdRun: e.run <= samples.length ? e.run : null,
        durationMs: (e.destroyed ?? now) - e.created,
        status: e.destroyed !== undefined ? 'destroyed' : !last.has(e.id) ? 'missing' : first.has(e.id) ? 'survivor' : 'late',
      }))
      return {
        available: true,
        metrics: {
          baseline: baseline.size,
          created: entries.length,
          ignored: records.size - entries.length,
          destroyed: rows.filter((r) => r.status === 'destroyed').length,
          survivors: rows.filter((r) => r.status === 'survivor').length,
          late: rows.filter((r) => r.status === 'late').length,
        },
        samples: [...samples],
        rows,
      }
    },
    dispose() {
      app.removeListener('web-contents-created', created)
      for (const { ref, listener } of listeners.values()) ref.deref()?.removeListener('destroyed', listener)
      listeners.clear()
    },
  }
}
