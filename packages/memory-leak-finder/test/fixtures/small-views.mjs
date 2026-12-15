import { Session } from 'node:inspector/promises'
import * as measure from '../../src/parts/MeasureSmallViewsPinningBuffers/MeasureSmallViewsPinningBuffers.ts'

const inspector = new Session()
inspector.connect()
let rejectDirectLookup = false
let replace = false
let ownerLookups = 0
const rpc = {
  /** @param {string} method @param {object} options */
  async invoke(method, options) {
    if (method === 'HeapProfiler.getObjectByHeapObjectId' && rejectDirectLookup) {
      rejectDirectLookup = false
      if (replace) {
        Reflect.set(Reflect.get(globalThis, 'viewFixture'), 'swapped', new Uint8Array(new ArrayBuffer(9 * mib), 0, 7))
      }
      throw new Error('Object is not available')
    }
    if (method === 'HeapProfiler.getHeapObjectId') {
      ownerLookups++
      if (replace) {
        replace = false
        rejectDirectLookup = true
      }
    }
    return { result: await inspector.post(method, options) }
  },
  on: inspector.on.bind(inspector),
  off: inspector.off.bind(inspector),
  dispose() {},
}
const mib = 1024 * 1024
function allocate() {
  const buffer = new ArrayBuffer(8 * mib)
  const small = new Uint8Array(buffer, 7, 32)
  Object.defineProperty(small, 'byteLength', {
    get() {
      throw new Error('own getter invoked')
    },
  })
  const overlap = new ArrayBuffer(7 * mib)
  const parent = new ArrayBuffer(6 * mib)
  const many = new ArrayBuffer(2 * mib)
  Reflect.set(globalThis, 'viewFixture', {
    small,
    swapped: new Uint8Array(new ArrayBuffer(9 * mib), 0, 7),
    overlap: [Buffer.from(overlap, 0, 32), new DataView(overlap, 16, 32)],
    independent: new Uint8Array(parent, 13, 32),
    extra: { parent },
    copy: new Uint8Array(5 * mib).slice(1, 33),
    full: new Uint8Array(4 * mib),
    shared: new Uint8Array(new SharedArrayBuffer(3 * mib), 0, 15),
    overBudget: Array.from({ length: 4097 }, () => new Uint8Array(many, 0, 1)),
    pool: Buffer.from(new ArrayBuffer(Buffer.poolSize), 0, 7),
  })
}

try {
  const args = measure.create(/** @type {any} */ (rpc))
  const before = await measure.start(...args)
  allocate()
  // Simulate unavailable lookups for the largest two stores. Replace
  // the first view after the snapshot, leaving the second one unchanged.
  replace = true
  rejectDirectLookup = true
  const after = await measure.stop(...args)
  Reflect.deleteProperty(globalThis, 'viewFixture')
  const released = await measure.stop(...args)
  process.stdout.write(
    JSON.stringify({
      ownerLookups,
      poolSize: Buffer.poolSize,
      growth: measure.compare(before, after),
      released: measure.compare(after, released),
    }),
  )
} finally {
  inspector.disconnect()
}
