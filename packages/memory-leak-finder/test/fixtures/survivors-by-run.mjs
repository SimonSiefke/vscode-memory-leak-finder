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

/** @type {Record<string, (() => number)[]>} */
const fixture = { periodic: [], once: [], rolling: [] }
/** @param {number} run */
function exercise(run) {
  if (run % 2 === 0)
    fixture.periodic.push(function periodicRetention() {
      return run
    })
  if (run === 1) {
    for (let k = 0; k < 8; k++)
      fixture.once.push(function oneTimeCache() {
        return k
      })
  }
  fixture.rolling.push(function rollingCache() {
    return run
  })
  if (fixture.rolling.length > 8) fixture.rolling.shift()
}

const measure = await getCombinedMeasure(/** @type {any} */ (rpc), 'survivors-by-run', 1, process.pid)
const runs = 17
try {
  const before = await measure.start()
  for (let i = 1; i <= runs; i++) {
    exercise(i)
    await measure.runCompletion()
  }
  const after = await measure.stop()
  await measure.releaseResources()
  const { survivorsByRun, isLeak } = await measure.compare(before, after, { runs })
  assert.equal(isLeak, false)
  assert.deepEqual(survivorsByRun.checkpoints, [0, 1, 5, 9, 13, 17])
  const controls = {
    periodicRetention: [0, 2, 2, 2, 2],
    oneTimeCache: [8, 0, 0, 0, 0],
    rollingCache: [0, 0, 0, 4, 4],
  }
  for (const [name, expected] of Object.entries(controls)) {
    const row = survivorsByRun.rows.find(/** @param {{ name: string }} item */ (item) => item.name === name)
    assert.ok(row, 'missing ' + name)
    assert.deepEqual(row.survivorCounts, expected)
    assert.equal(row.count, 8)
    assert.match(row.sourceLocation, /survivors-by-run\.mjs:\d+:\d+$/)
    assert.ok(row.path.length > 0)
    console.log(JSON.stringify(row))
  }
} finally {
  await measure.releaseResources()
  inspector.disconnect()
}
