import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { install } from '../src/parts/MeasureWebglResourcesGrowth/Tracker.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureWebglResourcesGrowth
test('resolves webgl-resources-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'webgl-resources-growth')).toBe(measure)
})

test('counts surviving resources per kind, excluding deleted objects and lost contexts', () => {
  class Context {
    lost = false
    isContextLost() {
      return this.lost
    }
    createTexture() {
      return {}
    }
    createBuffer() {
      return {}
    }
    deleteTexture(_texture: object) {}
  }
  const create = Context.prototype.createTexture
  const tracker = install({ WebGLRenderingContext: Context })
  const gl = new Context()
  const texture = gl.createTexture()
  const before = tracker.snapshot()
  expect(before).toEqual({ Texture: 1 })
  new Context().deleteTexture(texture)
  expect(tracker.snapshot()).toEqual(before)
  gl.deleteTexture(texture)
  const buffer = gl.createBuffer()
  const after = tracker.snapshot()
  expect(after).toEqual({ Buffer: 1 })
  expect(measure.isLeak(measure.compare(before, after))).toBe(true)
  gl.lost = true
  expect(tracker.snapshot()).toEqual({})
  expect(buffer).toBeDefined()
  tracker.dispose()
  expect(Context.prototype.createTexture).toBe(create)
})
