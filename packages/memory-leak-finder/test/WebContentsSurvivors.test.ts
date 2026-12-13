import { EventEmitter } from 'node:events'
import { expect, test } from '@jest/globals'
import { install } from '../src/parts/MeasureWebContentsSurvivors/Tracker.ts'
class Contents extends EventEmitter {
  constructor(
    readonly id: number,
    readonly url = 'about:blank',
  ) {
    super()
  }
  isDestroyed() {
    return false
  }
  getOwnerBrowserWindow() {
    return { id: 42 }
  }
  getType() {
    return 'window'
  }
  getURL() {
    return this.url
  }
}
test('follows identities across both checks, excluding baseline and DevTools, then removes all listeners', async () => {
  const app = new EventEmitter()
  const all = [new Contents(1)]
  const create = (c: Contents) => {
    all.push(c)
    app.emit('web-contents-created', {}, c)
    return c
  }
  const tracker = install({ app, webContents: { getAllWebContents: () => all } }, async (ms) => {
    if (ms === 750) {
      all.splice(2, 1)[0].emit('destroyed')
      create(new Contents(5))
    }
  })
  create(new Contents(2))
  create(new Contents(3))
  create(new Contents(4, 'devtools://devtools'))
  tracker.checkpoint?.()
  await tracker.settle?.()
  expect(tracker.snapshot()).toMatchObject({
    samples: [2],
    metrics: { created: 3, destroyed: 1, survivors: 1, ignored: 1, late: 1 },
    rows: [
      { id: 2, status: 'survivor', ownerWindowId: 42 },
      { id: 3, status: 'destroyed' },
      { id: 5, status: 'late', createdRun: null },
    ],
  })
  tracker.dispose()
  expect(app.listenerCount('web-contents-created')).toBe(0)
  expect(all.map((c) => c.listenerCount('destroyed'))).toEqual([0, 0, 0, 0])
})
test('unavailable outside Electron', () => {
  expect(install({}).snapshot()).toMatchObject({ available: false })
})
