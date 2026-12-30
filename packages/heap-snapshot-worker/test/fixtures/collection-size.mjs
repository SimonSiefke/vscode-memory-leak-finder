import { Session } from 'node:inspector/promises'
import { runInNewContext } from 'node:vm'
import { getCollectionSize } from '../../src/parts/GetCollectionSize/GetCollectionSize.ts'

// Takes the snapshots in a small process, since a snapshot of the test runner is slow.
const session = new Session()
session.connect()
/** @type {string[]} */
let chunks = []
session.on('HeapProfiler.addHeapSnapshotChunk', (message) => {
  chunks.push(message.params.chunk)
})

const takeSnapshot = async () => {
  chunks = []
  await session.post('HeapProfiler.takeHeapSnapshot')
  const { edges, nodes, snapshot, strings } = JSON.parse(chunks.join(''))
  return { ...snapshot, edges: Uint32Array.from(edges), locations: new Uint32Array(), nodes: Uint32Array.from(nodes), strings }
}

/** @param {number} count */
const objects = (count) => Array.from({ length: count }, () => ({}))
/** @param {number} count @returns {[object, object][]} */
const pairs = (count) => objects(count).map((key) => [key, key])

class CustomSet extends Set {}
class CustomMap extends Map {}

/** @type {Record<string, () => unknown>} */
const cases = {
  empty: () => [new Set(), new Map()],
  largeSet: () => new Set(objects(1000)),
  manySets: () => Array.from({ length: 200 }, () => new Set(objects(5))),
  customSet: () => new CustomSet(objects(300)),
  otherContext: () => runInNewContext('new Set(Array.from({ length: 300 }, () => ({})))'),
  deletedEntries: () => {
    const keys = objects(1000)
    const set = new Set(keys)
    for (const key of keys.slice(400)) {
      set.delete(key)
    }
    return [set, keys]
  },
  largeMap: () => new Map(pairs(1000)),
  numberKeys: () => new Map(objects(1000).map((value, index) => [index, value])),
  numberValues: () => new Map(objects(1000).map((key, index) => [key, index])),
  customMap: () => new CustomMap(pairs(300)),
  weakCollections: () => {
    const entries = pairs(1000)
    return [entries, new WeakSet(entries), new WeakMap(entries)]
  },
}

const measure = async () => {
  const snapshot = await takeSnapshot()
  return { map: getCollectionSize(snapshot, 'Map'), set: getCollectionSize(snapshot, 'Set') }
}

/** @type {Record<string, {map: number, set: number}>} */
const growth = {}
const kept = []
await measure()
for (const [name, create] of Object.entries(cases)) {
  const before = await measure()
  kept.push(create())
  const after = await measure()
  growth[name] = { map: after.map - before.map, set: after.set - before.set }
}
session.disconnect()
process.stdout.write(JSON.stringify(growth) + '\n')
