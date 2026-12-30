import { expect, test } from '@jest/globals'
import { EventEmitter } from 'node:events'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { install } from '../src/parts/MeasureEventEmitterListenerGrowth/Tracker.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureEventEmitterListenerGrowth
const listener = () => {}

test('detects growth on an existing emitter even when another releases listeners', () => {
  class Source extends EventEmitter {}
  const first = new Source().on('data', listener)
  const second = new Source().on('data', listener).on('data', listener)
  const tracker = install(Source.prototype)
  try {
    tracker.record([first, second])
    second.removeAllListeners()
    expect(first.on('data', listener).prependListener('data', listener)).toBe(first)
    const rows = tracker.snapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ emitterId: 0, emitter: 'Source', event: 'data', before: 1, after: 3, delta: 2 })
    expect(rows[0].registrationSites[0]).toContain('MeasureEventEmitterListenerGrowth.test')
    expect(getMeasure({ Measures }, 'event-emitter-listener-growth')).toBe(measure)
    expect(measure.isLeak(rows)).toBe(true)
  } finally {
    tracker.dispose()
  }
  expect(Source.prototype.on).toBe(EventEmitter.prototype.on)
  expect(Source.prototype.addListener).toBe(EventEmitter.prototype.addListener)
  expect(Source.prototype.prependListener).toBe(EventEmitter.prototype.prependListener)
})

test('ignores removed and fired once listeners, replaces no callbacks and distinguishes symbols', () => {
  class Source extends EventEmitter {}
  const event = Symbol('event')
  const emitter = new Source().once(event, listener)
  const tracker = install(Source.prototype)
  try {
    tracker.record([emitter])
    emitter.emit(event)
    emitter.addListener('data', listener).off('data', listener)
    emitter.prependOnceListener('done', listener)
    emitter.emit('done')
    expect(measure.isLeak(tracker.snapshot())).toBe(false)
    const other = Symbol('event')
    emitter.once(other, listener)
    expect(emitter.listeners(other)).toEqual([listener])
    expect(tracker.snapshot()).toMatchObject([{ event: 'Symbol(event)', before: 0, after: 1 }])
    emitter.off(other, listener)
    expect(tracker.snapshot()).toEqual([])
  } finally {
    tracker.dispose()
  }
})

test('reports registrations through cached methods even without a location', () => {
  class Source extends EventEmitter {}
  const emitter = new Source()
  const on = emitter.on.bind(emitter)
  const tracker = install(Source.prototype)
  try {
    tracker.record([emitter])
    on('cached', listener)
    expect(tracker.snapshot()).toMatchObject([{ event: 'cached', delta: 1, registrationSites: [] }])
  } finally {
    tracker.dispose()
  }
})
