import { Session } from 'node:inspector/promises'
import * as measure from '../../src/parts/MeasureGrowingCollectionsByOwner/MeasureGrowingCollectionsByOwner.ts'

const inspector = new Session()
inspector.connect()
const rpc = {
  /** @param {string} method @param {object} options */
  async invoke(method, options) {
    return { result: await inspector.post(method, options) }
  },
  on: inspector.on.bind(inspector),
  off: inspector.off.bind(inspector),
  dispose() {},
}
const args = measure.create(/** @type {import('../../src/parts/Session/Session.ts').Session} */ (/** @type {unknown} */ (rpc)))
/** @param {string} expression */
const evaluate = async (expression) => inspector.post('Runtime.evaluate', { expression, returnByValue: true })
try {
  await evaluate(`
    globalThis.owner = new (class DemoService {
      growing = new Map()
      shrinking = new Map([[1, 0], [2, 0], [3, 0]])
      set = new Set([{}])
      temporary = new Map()
      replaced = new Map([[1, 0]])
    })()
    globalThis.temporaryRef = new WeakRef(owner.temporary)
    undefined
  `)
  const before = await measure.start(...args)
  for (let i = 1; i <= 3; i++) {
    await evaluate(`
      owner.growing.set(${i}, 0)
      owner.shrinking.delete(${i})
      owner.set.add(${i})
      owner.temporary?.set(${i}, 0)
      owner.replaced = new Map([[${i}, 0]])
      undefined
    `)
    if (i === 2) await evaluate('owner.temporary = null')
    await new Promise((resolve) => setImmediate(resolve))
    await measure.runCompletion(...args)
  }
  const after = await measure.stop(...args)
  const report = measure.compare(before, after)
  const collected = (await evaluate('temporaryRef.deref() === undefined')).result.value
  /** @param {(typeof report.growing)[number]} row */
  const fixture = (row) => row.ownerPath?.some((segment) => segment.startsWith('DemoService.'))
  console.log(JSON.stringify({ collected, growing: report.growing.filter(fixture), created: report.created.filter(fixture) }))
} finally {
  await measure.releaseResources(...args)
  inspector.disconnect()
}
