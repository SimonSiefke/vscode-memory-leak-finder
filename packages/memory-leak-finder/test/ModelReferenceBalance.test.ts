import { expect, test } from '@jest/globals'
import { install } from '../src/parts/MeasureModelReferenceBalance/Tracker.ts'

class ReferenceCollection {
  readonly model = {}
  acquire(_key: string) {
    return { object: this.model, dispose() {} }
  }
}
class ResourceModelCollection extends ReferenceCollection {}

test('distinguishes multiple references to the same model and counts each release once', async () => {
  const original = ReferenceCollection.prototype.acquire
  const tracker = await install(ReferenceCollection.prototype)
  const collection = new ResourceModelCollection()
  try {
    new ReferenceCollection().acquire('ignore')
    const a = collection.acquire('file:///user/a.ts?query')
    const b = collection.acquire('file:///user/a.ts?query')
    expect(a.object).toBe(b.object)
    a.dispose()
    a.dispose()
    tracker.checkpoint?.()
    const c = collection.acquire('file:///user/a.ts?query')
    tracker.checkpoint?.()
    expect(tracker.snapshot()).toMatchObject({
      samples: [1, 2],
      metrics: { acquired: 3, peak: 2, released: 1, outstanding: 2 },
      rows: [
        { id: 2, resource: 'a.ts', acquiredRun: 1 },
        { id: 3, acquiredRun: 2 },
      ],
    })
    b.dispose()
    c.dispose()
    expect(tracker.snapshot()).toMatchObject({ metrics: { outstanding: 0, released: 3 }, rows: [] })
  } finally {
    tracker.dispose()
  }
  expect(ReferenceCollection.prototype.acquire).toBe(original)
})
test('unavailable when the development module is absent', async () => {
  expect((await install({})).snapshot()).toMatchObject({ available: false })
})
