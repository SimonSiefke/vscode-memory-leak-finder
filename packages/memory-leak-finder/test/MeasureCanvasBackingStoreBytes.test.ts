import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureCanvasBackingStoreBytes
test('resolves canvas-backing-store-bytes through the public registry', () => {
  expect(getMeasure({ Measures }, 'canvas-backing-store-bytes')).toBe(measure)
})

test('uses pixel dimensions and detects resizing without additional elements', () => {
  const canvas = { width: 10, height: 20 }
  const read = () => {
    const html = measure.sample.call([canvas])
    const offscreen = measure.sample.call([{ width: 0, height: 500 }])
    return { html, offscreen, bytes: html.bytes + offscreen.bytes }
  }
  const before = read()
  expect(before.bytes).toBe(800)
  canvas.width = 30
  const after = read()
  expect(measure.compare(before, after).delta).toBe(1600)
  expect(measure.isLeak(measure.compare(after, before))).toBe(false)
})
