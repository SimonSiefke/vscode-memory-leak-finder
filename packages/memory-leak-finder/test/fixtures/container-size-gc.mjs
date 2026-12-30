import { Session } from 'node:inspector/promises'

const kind = process.argv[2]
const getter = await import(`../../src/parts/Get${kind}Size/Get${kind}Size.ts`)
const inspector = new Session()
inspector.connect()
const rpc = {
  /** @param {string} method @param {object} options */
  async invoke(method, options) {
    return { result: await inspector.post(method, options) }
  },
  dispose() {},
  /** @param {string} event @param {(message: object) => void} listener */
  off(event, listener) {
    inspector.off(event, listener)
  },
  /** @param {string} event @param {(message: object) => void} listener */
  on(event, listener) {
    inspector.on(event, listener)
  },
}
/** @param {string} expression */
const evaluate = async (expression) => inspector.post('Runtime.evaluate', { expression, returnByValue: true })
const getSize = () => getter[`get${kind}Size`](rpc)
try {
  // The prototype of a subclass inherits the size getter, but is not a collection.
  await evaluate(`globalThis.Custom = class extends ${kind} {}; undefined`)
  await getSize()
  const before = await getSize()
  await evaluate(
    `globalThis.keys = Array.from({length: 1000}, () => ({}))
    globalThis.containers = Array.from({length: 10}, (_, i) => new Custom(keys.slice(i * 100, i * 100 + 100).map(key => ${kind === 'Map' ? '[key, key]' : 'key'})))
    globalThis.references = containers.map(x => new WeakRef(x)); undefined`,
  )
  const after = await getSize()
  await evaluate('globalThis.containers = undefined')
  await new Promise((resolve) => setTimeout(resolve, 0))
  await inspector.post('HeapProfiler.collectGarbage')
  await inspector.post('HeapProfiler.collectGarbage')
  const result = await evaluate('references.filter(ref => ref.deref() !== undefined).length')
  process.stdout.write(JSON.stringify({ alive: result.result.value, growth: after - before }) + '\n')
} finally {
  inspector.disconnect()
}
