import type { EventEmitter } from 'node:events'

export interface Growth {
  readonly emitterId: number
  readonly emitter: string
  readonly event: string
  readonly before: number
  readonly after: number
  readonly delta: number
  readonly registrationSites: readonly string[]
}

// Serialized into the inspected Node.js process. Keep neither emitters nor callbacks alive.
/* istanbul ignore next */
export const install = (prototype = process.getBuiltinModule('node:events').EventEmitter.prototype) => {
  type Event = string | symbol
  type Entry = {
    before: Map<Event, number>
    sites: Map<Event, WeakMap<Function, Set<string>>>
  }
  let baseline = new WeakMap<EventEmitter, Entry>()
  const refs: WeakRef<EventEmitter>[] = []
  const { eventNames, rawListeners, listenerCount, on, addListener, prependListener } = prototype

  // Use the actual listeners at both checkpoints. The hooks supply optional locations only.
  const record = (emitters: EventEmitter[]) => {
    for (const emitter of emitters) {
      const before = new Map<Event, number>()
      for (const event of eventNames.call(emitter)) before.set(event, listenerCount.call(emitter, event))
      baseline.set(emitter, { before, sites: new Map() })
      refs.push(new WeakRef(emitter))
    }
  }

  const wrap = (original: typeof on) => {
    function register(this: EventEmitter, event: Event, listener: (...args: any[]) => void) {
      const result = original.call(this, event, listener)
      const entry = baseline.get(this)
      if (!entry) return result
      // Applications may customize Error.prepareStackTrace. Never break registration for a missing stack.
      try {
        const trace: { stack?: string } = {}
        Error.captureStackTrace(trace, register)
        const site = trace.stack
          ?.split('\n')
          .slice(1)
          .find((line) => !line.includes('node:events:'))
          ?.trim()
        if (site) {
          let callbacks = entry.sites.get(event)
          if (!callbacks) {
            callbacks = new WeakMap()
            entry.sites.set(event, callbacks)
          }
          let sites = callbacks.get(listener)
          if (!sites) {
            sites = new Set()
            callbacks.set(listener, sites)
          }
          if (sites.size < 10) sites.add(site)
        }
      } catch {}
      return result
    }
    return register
  }

  const snapshot = () => {
    const rows: Growth[] = []
    for (const [emitterId, ref] of refs.entries()) {
      const emitter = ref.deref()
      if (!emitter) continue
      const entry = baseline.get(emitter)!
      for (const event of eventNames.call(emitter)) {
        const before = entry.before.get(event) ?? 0
        const after = listenerCount.call(emitter, event)
        if (after <= before) continue
        const sites = new Set<string>()
        const callbacks = entry.sites.get(event)
        if (callbacks) {
          for (const listener of rawListeners.call(emitter, event)) {
            for (const site of callbacks.get(listener) ?? []) if (sites.size < 10) sites.add(site)
          }
        }
        rows.push({
          emitterId,
          emitter: emitter.constructor?.name ?? 'EventEmitter',
          event: String(event),
          before,
          after,
          delta: after - before,
          registrationSites: [...sites],
        })
      }
    }
    return rows.sort((a, b) => b.delta - a.delta)
  }

  const wrappedOn = wrap(on)
  const wrappedAdd = on === addListener ? wrappedOn : wrap(addListener)
  const wrappedPrepend = wrap(prependListener)
  const dispose = () => {
    refs.length = 0
    baseline = new WeakMap()
    if (prototype.on === wrappedOn) prototype.on = on
    if (prototype.addListener === wrappedAdd) prototype.addListener = addListener
    if (prototype.prependListener === wrappedPrepend) prototype.prependListener = prependListener
  }
  try {
    prototype.on = wrappedOn
    prototype.addListener = wrappedAdd
    prototype.prependListener = wrappedPrepend
  } catch (error) {
    dispose()
    throw error
  }
  return { record, snapshot, dispose }
}
