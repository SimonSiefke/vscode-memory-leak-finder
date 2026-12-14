// Serialized into the workbench. Keep only scalar request metadata in the report.
/* istanbul ignore next */
export const install = async (prototype?: any, now = () => performance.now()) => {
  if (!prototype) {
    try {
      const url = new URL('vs/workbench/services/extensions/common/rpcProtocol.js', (globalThis as any)._VSCODE_FILE_ROOT)
      prototype = (await import(url.href)).RPCProtocol.prototype
    } catch {}
  }
  const remoteCall = prototype?._remoteCall
  const dispose = prototype?.dispose
  if (typeof remoteCall !== 'function' || typeof dispose !== 'function') {
    const reason = 'rpc-cancellation-tail requires an unbundled VS Code development renderer'
    return { available: false, reason, snapshot: () => ({ available: false, reason, metrics: {}, rows: [] }), dispose() {} }
  }
  type Request = { protocol: number; request: number; name: string; canceledAt?: number; canceledRun?: number }
  const pending = new Map<string, Request>()
  const protocols = new WeakMap<object, { id: number; logger: unknown; original: unknown }>()
  const instances: WeakRef<any>[] = []
  const rows: {
    name: string
    protocol: number
    request: number
    outcome: string
    durationMs: number
    canceledRun: number
    endRun: number
  }[] = []
  const samples: number[] = []
  const metrics = {
    requests: 0,
    canceled: 0,
    repliedAfterCancel: 0,
    errorsAfterCancel: 0,
    disconnected: 0,
    unmatchedCancels: 0,
    completedWithoutCancel: 0,
    omitted: 0,
  }
  const finish = (key: string, outcome: string) => {
    const entry = pending.get(key)
    if (!entry) return
    pending.delete(key)
    if (outcome === 'disconnected') metrics.disconnected++
    if (entry.canceledAt === undefined) {
      if (outcome !== 'disconnected') metrics.completedWithoutCancel++
      return
    }
    if (outcome === 'reply') metrics.repliedAfterCancel++
    if (outcome === 'error') metrics.errorsAfterCancel++
    if (rows.length >= 2000) {
      metrics.omitted++
      return
    }
    rows.push({
      name: entry.name,
      protocol: entry.protocol,
      request: entry.request,
      canceledRun: entry.canceledRun!,
      endRun: samples.length + 1,
      durationMs: now() - entry.canceledAt,
      outcome,
    })
  }
  const observe = (protocol: number, request: number, initiator: number, label: string) => {
    // The local initiator owns the clock for both cancel and reply. An ack is not completion.
    if (initiator !== 0) return
    const key = protocol + ':' + request
    if (label.startsWith('request: ')) {
      metrics.requests++
      pending.set(key, { protocol, request, name: label.slice(9).replace(/\($/, '') })
    } else if (label === 'cancel') {
      const entry = pending.get(key)
      if (!entry) metrics.unmatchedCancels++
      else if (entry.canceledAt === undefined) {
        metrics.canceled++
        entry.canceledAt = now()
        entry.canceledRun = samples.length + 1
      }
    } else if (label === 'receiveReply:' || label === 'receiveReplyErr:') {
      finish(key, label === 'receiveReply:' ? 'reply' : 'error')
    }
  }
  const attach = (instance: any) => {
    const original = instance._logger
    const id = instances.push(new WeakRef(instance))
    const wrap =
      (method: string) =>
      (...args: any[]) => {
        observe(id, args[1], args[2], args[3])
        return original?.[method](...args)
      }
    const logger = { logIncoming: wrap('logIncoming'), logOutgoing: wrap('logOutgoing') }
    protocols.set(instance, { id, logger, original })
    instance._logger = logger
  }
  const detach = (instance: any) => {
    const state = protocols.get(instance)
    if (!state) return
    if (instance._logger === state.logger) instance._logger = state.original
    protocols.delete(instance)
    for (const [key, entry] of pending) if (entry.protocol === state.id) finish(key, 'disconnected')
  }
  const call = function (this: any, ...args: unknown[]) {
    if (!protocols.has(this)) attach(this)
    return remoteCall.apply(this, args)
  }
  const close = function (this: any, ...args: unknown[]) {
    detach(this)
    return dispose.apply(this, args)
  }
  prototype._remoteCall = call
  prototype.dispose = close
  const outstanding = () => Array.from(pending.values()).filter((entry) => entry.canceledAt !== undefined)
  return {
    available: true,
    checkpoint() {
      samples.push(outstanding().length)
    },
    snapshot() {
      const time = now()
      const waiting = outstanding().map((entry) => ({
        name: entry.name,
        protocol: entry.protocol,
        request: entry.request,
        canceledRun: entry.canceledRun,
        durationMs: time - entry.canceledAt!,
        outcome: 'pending',
      }))
      const oldestMs = waiting.reduce((a, b) => Math.max(a, b.durationMs), 0)
      return {
        available: true,
        metrics: { ...metrics, oldestMs, pendingCanceled: waiting.length, pendingWithoutCancel: pending.size - waiting.length },
        samples: [...samples],
        rows: [...waiting, ...rows].sort((a, b) => b.durationMs - a.durationMs),
      }
    },
    dispose() {
      if (prototype._remoteCall === call) prototype._remoteCall = remoteCall
      if (prototype.dispose === close) prototype.dispose = dispose
      for (const ref of instances) {
        const instance = ref.deref()
        if (instance) detach(instance)
      }
      pending.clear()
    },
  }
}
