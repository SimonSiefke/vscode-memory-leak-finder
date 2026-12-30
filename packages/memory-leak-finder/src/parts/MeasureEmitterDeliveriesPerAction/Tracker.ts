// Serialized into the unbundled renderer. No event values or callback references enter the report.
/* istanbul ignore next */
export const install = async (prototype?: any) => {
  if (!prototype) {
    try {
      const url = new URL('vs/base/common/event.js', (globalThis as any)._VSCODE_FILE_ROOT)
      prototype = (await import(url.href)).Emitter.prototype
    } catch {}
  }
  const fire = prototype?.fire
  const deliver = prototype?._deliver
  if (typeof fire !== 'function' || typeof deliver !== 'function') {
    const reason = 'emitter-deliveries-per-action requires an unbundled VS Code development renderer'
    return { available: false, reason, dispose() {}, snapshot: () => ({ available: false, reason, metrics: {}, rows: [] }) }
  }
  const ids = new WeakMap<object, number>()
  let registrations = new WeakMap<object, string>()
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'event')
  let wrappedGet: (() => unknown) | undefined
  let active = true
  let nextId = 0
  let focused = false
  let collecting = true
  const source = () =>
    (new Error().stack?.match(/(?:vscode-file|file):\/\/[^\n()]+\.js:\d+:\d+/g) ?? [])
      .find((url) => !url.includes('/base/common/event.js:'))
      ?.split('/out/')
      .at(-1) ?? 'unknown'
  // Optional second pass. Track registrations made via the getter during this capture.
  const enableSites = () => {
    if (!descriptor?.get || !descriptor.configurable || wrappedGet) return
    const get = descriptor.get
    const wrappers = new WeakMap<object, Function>()
    wrappedGet = function (this: any) {
      const event = get.call(this)
      let wrapped = wrappers.get(event)
      if (!wrapped) {
        const emitter = this
        wrapped = (...args: unknown[]) => {
          const before = emitter._size
          const subscription = event(...args)
          if (active && emitter._size === before + 1) {
            const entry = Array.isArray(emitter._listeners) ? emitter._listeners.at(-1) : emitter._listeners
            if (entry) registrations.set(entry, source())
          }
          return subscription
        }
        wrappers.set(event, wrapped)
      }
      return wrapped
    }
    Object.defineProperty(prototype, 'event', { ...descriptor, get: wrappedGet })
  }
  type Row = { id: number; name: string; events: number; count: number; sites: Map<string, number> }
  const rows = new Map<number, Row>()
  const rowFor = (emitter: any) => {
    let id = ids.get(emitter)
    if (!id) {
      id = ++nextId
      ids.set(emitter, id)
    }
    let row = rows.get(id)
    if (!row) {
      row = { id, name: emitter._options?.leakWarningName || emitter.constructor.name, events: 0, count: 0, sites: new Map() }
      rows.set(id, row)
    }
    return row
  }
  const onFire = function (this: any, ...args: unknown[]) {
    if (collecting) rowFor(this).events++
    return fire.apply(this, args)
  }
  const callbackName = (callback: Function) => {
    try {
      const name = Object.getOwnPropertyDescriptor(callback, 'name')?.value
      if (typeof name === 'string' && name) return name
    } catch {
      /* A proxy can reject descriptor access. */
    }
    return 'anonymous'
  }
  const onDeliver = function (this: any, listener: any, ...args: unknown[]) {
    if (collecting && listener) {
      // A nested fire can finish another emitter's shared delivery queue.
      const row = rowFor(this._deliveryQueue?.current ?? this)
      row.count++
      const site = registrations.get(listener) ?? callbackName(listener.value)
      row.sites.set(site, (row.sites.get(site) ?? 0) + 1)
    }
    return deliver.call(this, listener, ...args)
  }
  prototype.fire = onFire
  prototype._deliver = onDeliver
  const totals = () => {
    let events = 0,
      callbacks = 0
    let missingFires = false
    for (const row of rows.values()) {
      if (row.count && !row.events) missingFires = true
      events += row.events
      callbacks += row.count
    }
    return { events, callbacks, emitters: rows.size, callbacksPerEvent: events && !missingFires ? callbacks / events : null }
  }
  const samples: Array<ReturnType<typeof totals> & { focused: boolean }> = []
  const results: {
    id: number
    name: string
    run: number
    events: number
    count: number
    callbacksPerEvent: number | null
    sites: Record<string, number>
  }[] = []
  const checkpoint = () => {
    samples.push({ ...totals(), focused })
    const top = Array.from(rows.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 100)
    for (const { sites, ...row } of top) {
      results.push({
        ...row,
        run: samples.length,
        callbacksPerEvent: row.events ? row.count / row.events : null,
        sites: Object.fromEntries(sites),
      })
    }
    rows.clear()
    collecting = true
    focused = false
  }
  return {
    available: true,
    enableSites,
    checkpoint,
    beginAction() {
      rows.clear()
      collecting = true
      focused = true
    },
    endAction() {
      collecting = false
    },
    snapshot() {
      if (!samples.length) checkpoint()
      return {
        available: true,
        registrationStacks: !!wrappedGet,
        metrics: {
          runs: samples.length,
          events: samples.reduce((a, b) => a + b.events, 0),
          callbacks: samples.reduce((a, b) => a + b.callbacks, 0),
        },
        samples: [...samples],
        rows: [...results],
      }
    },
    dispose() {
      active = false
      collecting = false
      if (prototype.fire === onFire) prototype.fire = fire
      if (prototype._deliver === onDeliver) prototype._deliver = deliver
      if (wrappedGet && descriptor && Object.getOwnPropertyDescriptor(prototype, 'event')?.get === wrappedGet)
        Object.defineProperty(prototype, 'event', descriptor)
      rows.clear()
      wrappedGet = undefined
      registrations = new WeakMap()
      results.length = 0
      samples.length = 0
    },
  }
}
