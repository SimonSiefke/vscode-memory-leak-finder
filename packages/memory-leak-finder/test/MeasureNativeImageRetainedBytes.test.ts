import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureNativeImageRetainedBytes
test('resolves native-image-retained-bytes through the public registry', () => {
  expect(getMeasure({ Measures }, 'native-image-retained-bytes')).toBe(measure)
})

test('uses actual dimensions for each scale, skips empty images and ignores prototype-only matches', () => {
  const image = { isEmpty: () => false, getScaleFactors: () => [1, 2], getSize: () => ({ width: 4, height: 8 }) }
  const before = measure.sample.call([{ isEmpty: () => true }])
  const after = measure.sample.call([
    image,
    {
      isEmpty() {
        throw new TypeError('Illegal invocation')
      },
    },
  ])
  expect(after).toEqual({ images: 1, representations: 2, bytes: 640 })
  expect(measure.isLeak(measure.compare(before, after))).toBe(true)
  expect(measure.isLeak(measure.compare(after, before))).toBe(false)
})
