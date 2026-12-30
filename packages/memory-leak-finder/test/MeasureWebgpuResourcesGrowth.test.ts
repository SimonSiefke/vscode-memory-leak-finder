import { expect, test } from '@jest/globals'
import { getMeasure } from '../src/parts/GetMeasure/GetMeasure.ts'
import { install } from '../src/parts/MeasureWebgpuResourcesGrowth/Tracker.ts'
import * as Measures from '../src/parts/Measures/Measures.ts'

const measure = Measures.MeasureWebgpuResourcesGrowth
test('resolves webgpu-resources-growth through the public registry', () => {
  expect(getMeasure({ Measures }, 'webgpu-resources-growth')).toBe(measure)
})

test('excludes destroyed resources and resources of a destroyed device', () => {
  class Buffer {
    destroy() {}
  }
  class Texture {
    destroy() {}
  }
  class Device {
    createBuffer() {
      return new Buffer()
    }
    createTexture() {
      return new Texture()
    }
    destroy() {}
  }
  const create = Device.prototype.createBuffer
  const tracker = install({ GPUDevice: Device, GPUBuffer: Buffer, GPUTexture: Texture })
  const device = new Device()
  const buffer = device.createBuffer()
  const texture = device.createTexture()
  const before = tracker.snapshot()
  expect(before).toEqual({ Buffer: 1, Texture: 1 })
  buffer.destroy()
  expect(tracker.snapshot()).toEqual({ Texture: 1 })
  device.destroy()
  expect(tracker.snapshot()).toEqual({})
  expect(measure.isLeak(measure.compare(before, tracker.snapshot()))).toBe(false)
  expect(texture).toBeDefined()
  tracker.dispose()
  expect(Device.prototype.createBuffer).toBe(create)
})
