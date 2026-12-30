import { expect, test } from '@jest/globals'
import { install } from '../src/parts/MeasureTerminalBackpressure/Tracker.ts'
class Terminal {
  _unacknowledgedCharCount = 0
  _isPtyPaused = false
  listeners = new Set<(chunk: string) => void>()
  exit = new Set<() => void>()
  onProcessData(fn: (chunk: string) => void) {
    this.listeners.add(fn)
    return { dispose: () => this.listeners.delete(fn) }
  }
  onProcessExit(fn: () => void) {
    this.exit.add(fn)
    return { dispose: () => this.exit.delete(fn) }
  }
  start() {
    return true
  }
  output(count: number) {
    this._unacknowledgedCharCount += count
    this._isPtyPaused = this._unacknowledgedCharCount > 100
    for (const listener of this.listeners) listener('x'.repeat(count))
  }
  acknowledgeDataEvent(count: number) {
    this._unacknowledgedCharCount -= count
    if (this._unacknowledgedCharCount < 5) this._isPtyPaused = false
  }
  clearUnacknowledgedChars() {
    this._unacknowledgedCharCount = 0
    this._isPtyPaused = false
  }
}
test('records time paused across partial acknowledgments, excludes resets and removes hooks', () => {
  let time = 0
  const original = Terminal.prototype.start
  const tracker = install(Terminal.prototype, 5, () => time)
  const terminal = new Terminal()
  try {
    tracker.attach?.(terminal)
    expect(terminal.start()).toBe(true)
    terminal.output(110)
    time = 10
    terminal.acknowledgeDataEvent(50)
    tracker.checkpoint?.()
    time = 40
    terminal.acknowledgeDataEvent(56)
    expect(tracker.snapshot()).toMatchObject({
      samples: [{ pausedMs: 10, backlog: 60 }],
      metrics: { characters: 110, peakBacklog: 110, pausedMs: 40, pauses: 1, backlog: 4, maxDrainMs: 40 },
    })
    terminal.output(120)
    time = 100
    terminal.clearUnacknowledgedChars()
    expect(tracker.snapshot()).toMatchObject({ rows: [{ resets: 1, pausedMs: 100, maxDrainMs: 40, drainMs: null }] })
    terminal.output(1)
    for (const fn of terminal.exit) fn()
    expect(tracker.snapshot()).toMatchObject({ rows: [{ exited: true, drainMs: 0, pauses: 2 }] })
  } finally {
    tracker.dispose()
  }
  expect(terminal.listeners.size + terminal.exit.size).toBe(0)
  expect(Terminal.prototype.start).toBe(original)
})
test('unavailable when the PTY methods are missing', () => {
  expect(install({}).snapshot()).toMatchObject({ available: false })
})
