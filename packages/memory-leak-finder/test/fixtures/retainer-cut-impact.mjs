import assert from 'node:assert/strict'
import { Session } from 'node:inspector/promises'
import { getCombinedMeasure } from '../../src/parts/GetCombinedMeasure/GetCombinedMeasure.ts'

const inspector = new Session()
inspector.connect()
const rpc = {
  /** @param {string} method @param {object} [params] */
  async invoke(method, params) {
    return { result: await inspector.post(method, params) }
  },
  on: inspector.on.bind(inspector),
  off: inspector.off.bind(inspector),
  dispose() {},
}

class CutImpactFixture {
  items = new Array(4096).fill('row')
}
/** @type {Record<string, CutImpactFixture>} */
const owners = {}
function populate() {
  owners.single = new CutImpactFixture()
  owners.cache = owners.listener = new CutImpactFixture()
  owners.first = owners.second = owners.third = new CutImpactFixture()
}

process.env.RETAINER_CUT_TARGET = 'CutImpactFixture'
const measure = await getCombinedMeasure(/** @type {any} */ (rpc), 'retainer-cut-impact', 1, process.pid)
try {
  const before = await measure.start()
  populate()
  await measure.runCompletion()
  const after = await measure.stop()
  await measure.releaseResources()
  const { retainerCutImpact, isLeak } = await measure.compare(before, after, { runs: 1 })
  assert.equal(isLeak, false)
  console.log(JSON.stringify(retainerCutImpact))
  assert.equal(retainerCutImpact.cuts.length, 3)
  const observed = new Set()
  for (const cut of retainerCutImpact.cuts) {
    if (cut.fields.length === 1) {
      observed.add('single')
      assert.equal(cut.fields[0].property, 'single')
      assert.ok(cut.impact.bytes > 4096)
      assert.equal(cut.jointOnly.bytes, 0)
    } else if (cut.targetStillReachable) {
      observed.add('triple')
      assert.equal(cut.impact.bytes, 0)
      assert.equal(cut.jointOnly.bytes, 0)
    } else {
      observed.add('pair')
      assert.deepEqual(new Set([cut.fields[0].property, cut.fields[1].property]), new Set(['cache', 'listener']))
      assert.equal(cut.fields[0].alone.bytes, 0)
      assert.equal(cut.fields[1].alone.bytes, 0)
      assert.ok(cut.impact.bytes > 4096)
      assert.deepEqual(cut.jointOnly, cut.impact)
    }
  }
  assert.deepEqual(observed, new Set(['single', 'pair', 'triple']))
  assert.equal(owners.cache, owners.listener)
  assert.equal(owners.first, owners.third)
} finally {
  await measure.releaseResources()
  inspector.disconnect()
}
