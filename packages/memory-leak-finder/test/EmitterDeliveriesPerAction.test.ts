import { expect, test } from '@jest/globals'
import { install } from '../src/parts/MeasureEmitterDeliveriesPerAction/Tracker.ts'
class Emitter {
  _listeners: { value: () => void }[] = []
  _size = 0
  private readonly subscribe = (value: () => void) => {
    this._listeners.push({ value })
    this._size++
  }
  get event() {
    return this.subscribe
  }
  fire() {
    for (const listener of this._listeners) this._deliver(listener)
  }
  _deliver(listener?: { value: () => void }) {
    listener?.value()
  }
}
test('distinguishes rising fan-out from more events in identical action windows', async () => {
  const original = Emitter.prototype._deliver
  const getter = Object.getOwnPropertyDescriptor(Emitter.prototype, 'event')?.get
  const tracker = await install(Emitter.prototype)
  const emitter = new Emitter()
  let count = 0
  try {
    tracker.enableSites?.()
    expect(emitter.event).toBe(emitter.event)
    for (let i = 0; i < 3; i++) {
      emitter.event(() => {
        count++
      })
      emitter.fire()
      tracker.beginAction?.()
      emitter.fire()
      emitter._deliver(undefined)
      tracker.endAction?.()
      emitter.fire()
      tracker.checkpoint?.()
    }
    expect(count).toBe(18)
    expect(tracker.snapshot()).toMatchObject({
      registrationStacks: true,
      metrics: { runs: 3, events: 3, callbacks: 6 },
      samples: [{ callbacks: 1 }, { callbacks: 2 }, { callbacks: 3, emitters: 1, events: 1, callbacksPerEvent: 3 }],
      rows: [
        { id: 1, count: 1 },
        { id: 1, count: 2 },
        { id: 1, count: 3 },
      ],
    })
  } finally {
    tracker.dispose()
  }
  expect(Emitter.prototype._deliver).toBe(original)
  expect(Object.getOwnPropertyDescriptor(Emitter.prototype, 'event')?.get).toBe(getter)
})
test('unmarked runs count all synchronous deliveries', async () => {
  const tracker = await install(Emitter.prototype)
  try {
    const emitter = new Emitter()
    emitter.fire()
    emitter.event(() => {})
    emitter.fire()
    expect(tracker.snapshot()).toMatchObject({ samples: [{ events: 2, callbacks: 1, focused: false }] })
  } finally {
    tracker.dispose()
  }
})
test('unavailable without emitter internals', async () => {
  expect((await install({})).snapshot()).toMatchObject({ available: false })
})
test('drained deliveries belong to the emitter in the shared queue and skip callback getters', async () => {
  const tracker = await install(Emitter.prototype)
  const first = new Emitter()
  const second = Object.assign(new Emitter(), { _deliveryQueue: { current: first } })
  let delivered = false
  const value = () => {
    delivered = true
  }
  Object.defineProperty(value, 'name', {
    get() {
      throw new Error('must not inspect')
    },
  })
  try {
    first.fire()
    second._deliver({ value })
    expect(delivered).toBe(true)
    expect(tracker.snapshot()).toMatchObject({ samples: [{ events: 1, emitters: 1, callbacks: 1 }], rows: [{ sites: { anonymous: 1 } }] })
  } finally {
    tracker.dispose()
  }
})
test('reports an unknown ratio for callbacks delivered via a previously bound fire', async () => {
  const emitter = new Emitter()
  const fire = emitter.fire.bind(emitter)
  emitter.event(() => {})
  const tracker = await install(Emitter.prototype)
  try {
    fire()
    new Emitter().fire()
    expect(tracker.snapshot()).toMatchObject({
      samples: [{ events: 1, callbacks: 1, callbacksPerEvent: null }],
      rows: [
        { events: 0, count: 1, callbacksPerEvent: null },
        { events: 1, count: 0, callbacksPerEvent: 0 },
      ],
    })
  } finally {
    tracker.dispose()
  }
})
