import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { install } from '../src/parts/MeasureAnimationFrameGrowth/Tracker.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureAnimationFrameGrowth
test('resolves animation-frame-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'animation-frame-growth')).toBe(measure)
})

test('firing removes a handle before a callback requeues itself, cancellation removes its replacement', () => {
  const queue = new Map<number, Function>()
  let next = 0
  const request = (callback: Function) => {
    queue.set(++next, callback)
    return next
  }
  const scope = {
    requestAnimationFrame: request,
    cancelAnimationFrame: (id: number) => {
      queue.delete(id)
    },
  }
  const tracker = install(scope)
  const tick = () => scope.requestAnimationFrame(tick)
  const id = tick()
  const before = tracker.snapshot()
  expect(before.pendingFrames).toBe(1)
  queue.get(id)!(123)
  expect(measure.isLeak(measure.compare(before, tracker.snapshot()))).toBe(false)
  scope.cancelAnimationFrame(next)
  expect(tracker.snapshot().pendingFrames).toBe(0)
  tracker.dispose()
  expect(scope.requestAnimationFrame).toBe(request)
})
