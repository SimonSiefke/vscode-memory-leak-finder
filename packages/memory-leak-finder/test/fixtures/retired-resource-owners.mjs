import { Session } from 'node:inspector/promises'
import * as measure from '../../src/parts/MeasureRetiredResourceOwners/MeasureRetiredResourceOwners.ts'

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
const target = /** @type {import('../../src/parts/Session/Session.ts').Session} */ (/** @type {unknown} */ (rpc))
const context = {
  processType: 'node',
  runs: 3,
  retiredResources: [
    { id: 'first.json', run: 1 },
    { id: 'logged.json', run: 2 },
    { id: 'third.schema.json', run: 3 },
  ],
}
const capture = async () => {
  const args = measure.create(target)
  const before = measure.start()
  const after = await measure.stop(...args)
  await measure.releaseResources(...args)
  return measure.compare(before, after, context)
}
try {
  await inspector.post('Runtime.evaluate', {
    expression: `
      globalThis.owner = new (class DemoService {
        active = new (class TextModel {uri = {path: '/workspace/first.json'}})()
        schemaCache = new Map([['file:///workspace/third.schema.json', {}]])
        logs = ['file:///workspace/logged.json', 'first.json']
        history = [{resource: 'file:///workspace/logged.json'}]
        unrelated = new (class OtherDocument {uri = '/workspace/not-first.json'})()
      })()
      undefined
    `,
  })
  const before = await capture()
  await inspector.post('Runtime.evaluate', { expression: 'owner.active = null; owner.schemaCache.clear()' })
  const after = await capture()
  console.log(JSON.stringify({ before, after }))
} finally {
  inspector.disconnect()
}
