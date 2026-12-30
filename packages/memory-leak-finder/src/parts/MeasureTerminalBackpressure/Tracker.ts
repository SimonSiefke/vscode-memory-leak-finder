// Serialized into the PTY host. The only strongly retained data are scalar counters.
/* istanbul ignore next */
export const install = (prototype?: any, ackSize?: number, now = () => performance.now()) => {
  let reason = 'terminal-backpressure requires an unbundled VS Code development PTY host (--inspect-ptyhost)'
  if (!prototype) {
    try {
      const realm = globalThis as any
      const root = realm._VSCODE_FILE_ROOT
      const requireModule = realm.process.getBuiltinModule('node:module').createRequire(root + '/bootstrap-esm.js')
      prototype = requireModule('./vs/platform/terminal/node/terminalProcess.js').TerminalProcess.prototype
      ackSize = requireModule('./vs/platform/terminal/common/terminal.js').FlowControlConstants.CharCountAckSize
    } catch (error) {
      reason += ' (' + (error as Error).message + ')'
    }
  }
  const start = prototype?.start
  const ack = prototype?.acknowledgeDataEvent
  const reset = prototype?.clearUnacknowledgedChars
  if (typeof start !== 'function' || typeof ack !== 'function' || typeof reset !== 'function' || typeof ackSize !== 'number') {
    return { available: false, reason, dispose() {}, snapshot: () => ({ available: false, reason, metrics: {}, rows: [] }) }
  }
  const threshold = ackSize
  const createRow = (id: number) => ({
    name: 'terminal ' + id,
    characters: 0,
    peakBacklog: 0,
    backlog: 0,
    pauses: 0,
    pausedMs: 0,
    pausedAt: null as number | null,
    lastData: null as number | null,
    drainMs: null as number | null,
    maxDrainMs: 0,
    resets: 0,
    exited: false,
  })
  type Row = ReturnType<typeof createRow>
  const rows: Row[] = []
  const terminals = new WeakMap<object, { row: Row; subscriptions: { dispose(): void }[] }>()
  const refs: WeakRef<any>[] = []
  const samples: { characters: number; backlog: number; pausedMs: number }[] = []
  const resume = (row: Row, t: number) => {
    if (row.pausedAt !== null) row.pausedMs += t - row.pausedAt
    row.pausedAt = null
  }
  const observe = (terminal: any, row: Row, output: boolean) => {
    const t = now()
    row.backlog = terminal._unacknowledgedCharCount
    row.peakBacklog = Math.max(row.peakBacklog, row.backlog)
    if (terminal._isPtyPaused) {
      if (row.pausedAt === null) {
        row.pausedAt = t
        if (output) row.pauses++
      }
    } else resume(row, t)
    if (output) {
      row.lastData = t
      row.drainMs = null
    }
    if (row.lastData !== null && row.backlog <= threshold && row.pausedAt === null && row.drainMs === null) {
      row.drainMs = t - row.lastData
      row.maxDrainMs = Math.max(row.maxDrainMs, row.drainMs)
    }
  }
  const attach = (terminal: any) => {
    if (
      terminals.has(terminal) ||
      terminal._store?.isDisposed ||
      typeof terminal._unacknowledgedCharCount !== 'number' ||
      typeof terminal.onProcessData !== 'function' ||
      typeof terminal.onProcessExit !== 'function'
    )
      return
    const row = createRow(rows.length + 1)
    observe(terminal, row, false)
    const subscriptions = [
      terminal.onProcessData((data: string) => {
        row.characters += data.length
        observe(terminal, row, true)
      }),
      terminal.onProcessExit(() => {
        row.exited = true
        resume(row, now())
      }),
    ]
    terminals.set(terminal, { row, subscriptions })
    rows.push(row)
    refs.push(new WeakRef(terminal))
  }
  const onStart = function (this: any, ...args: unknown[]) {
    attach(this)
    return start.apply(this, args)
  }
  const onAck = function (this: any, ...args: unknown[]) {
    const result = ack.apply(this, args)
    const row = terminals.get(this)?.row
    if (row && !row.exited) observe(this, row, false)
    return result
  }
  const onReset = function (this: any, ...args: unknown[]) {
    const result = reset.apply(this, args)
    const row = terminals.get(this)?.row
    if (row) {
      row.resets++
      row.lastData = null
      row.drainMs = null
      observe(this, row, false)
    }
    return result
  }
  prototype.start = onStart
  prototype.acknowledgeDataEvent = onAck
  prototype.clearUnacknowledgedChars = onReset
  const current = () => {
    const t = now()
    return rows.map(({ lastData, pausedAt, ...row }) => ({
      ...row,
      paused: pausedAt !== null,
      pausedMs: row.pausedMs + (pausedAt === null ? 0 : t - pausedAt),
      draining: lastData !== null && row.drainMs === null && !row.exited,
    }))
  }
  const totals = (data: ReturnType<typeof current>) => ({
    characters: data.reduce((sum, r) => sum + r.characters, 0),
    peakBacklog: data.reduce((max, r) => Math.max(max, r.peakBacklog), 0),
    backlog: data.reduce((sum, r) => (r.exited ? sum : sum + r.backlog), 0),
    pausedMs: data.reduce((sum, r) => sum + r.pausedMs, 0),
    pauses: data.reduce((sum, r) => sum + r.pauses, 0),
    maxDrainMs: data.reduce((max, r) => Math.max(max, r.maxDrainMs), 0),
  })
  return {
    available: true,
    prototype,
    attach,
    checkpoint() {
      samples.push(totals(current()))
    },
    snapshot() {
      const data = current()
      return { available: true, ackBatchChars: threshold, metrics: totals(data), samples: [...samples], rows: data }
    },
    dispose() {
      if (prototype.start === onStart) prototype.start = start
      if (prototype.acknowledgeDataEvent === onAck) prototype.acknowledgeDataEvent = ack
      if (prototype.clearUnacknowledgedChars === onReset) prototype.clearUnacknowledgedChars = reset
      for (const ref of refs) {
        const terminal = ref.deref()
        if (terminal) for (const d of terminals.get(terminal)?.subscriptions ?? []) d.dispose()
      }
    },
  }
}
