import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

export type CollectionKind = 'Map' | 'Set'

// The table of a V8 ordered hash table is an array which starts with the number
// of entries, the number of deleted entries and the number of buckets. The
// buckets follow, then the entries: key and chain for a Set, key, value and
// chain for a Map. There are two entries per bucket.
const headerLength = 3
const entriesPerBucket = 2
const entryLengths = { Map: 3, Set: 2 }

// The smallest table has two buckets, so its size tells how large a slot is.
const pointerSizes = [4, 8]

const getBucketCount = (selfSize: number, entryLength: number): number => {
  for (const pointerSize of pointerSizes) {
    // An array starts with its map and its length.
    const length = selfSize / pointerSize - 2
    const buckets = (length - headerLength) / (1 + entriesPerBucket * entryLength)
    // The number of buckets is a power of two.
    if (Number.isInteger(buckets) && buckets > 0 && Number.isInteger(Math.log2(buckets))) {
      return buckets
    }
  }
  return -1
}

/**
 * Adds up the sizes of all Maps or Sets, including those of subclasses.
 *
 * Small integers, booleans, null and undefined are not part of a heap snapshot.
 * Set entries and Map entries which consist only of such values are not counted.
 */
export const getCollectionSize = ({ edges, meta, nodes, strings }: Snapshot, kind: CollectionKind): number => {
  const indices = computeHeapSnapshotIndices(meta.node_types, meta.node_fields, meta.edge_types, meta.edge_fields)
  const { edgeNameFieldIndex, edgeToNodeFieldIndex, edgeTypeFieldIndex, ITEMS_PER_EDGE, ITEMS_PER_NODE } = indices
  const internalEdge = indices.edgeTypes.indexOf('internal')
  const table = strings.indexOf('table')
  const entryLength = entryLengths[kind]

  // Objects can come before or after their tables, so find the tables first.
  const bucketCounts = new Map<number, number>()
  let edge = 0
  for (let node = 0; node < nodes.length; node += ITEMS_PER_NODE) {
    const end = edge + nodes[node + indices.edgeCountFieldIndex] * ITEMS_PER_EDGE
    if (nodes[node + indices.typeFieldIndex] === indices.objectTypeIndex) {
      for (; edge < end; edge += ITEMS_PER_EDGE) {
        if (edges[edge + edgeTypeFieldIndex] !== internalEdge || edges[edge + edgeNameFieldIndex] !== table) {
          continue
        }
        const target = edges[edge + edgeToNodeFieldIndex]
        // Weak collections have tables too, but never one of these sizes.
        const buckets = getBucketCount(nodes[target + indices.selfSizeFieldIndex], entryLength)
        if (buckets !== -1) {
          bucketCounts.set(target, buckets)
        }
      }
    }
    edge = end
  }

  let size = 0
  edge = 0
  for (let node = 0; node < nodes.length; node += ITEMS_PER_NODE) {
    const end = edge + nodes[node + indices.edgeCountFieldIndex] * ITEMS_PER_EDGE
    const buckets = bucketCounts.get(node)
    if (buckets !== undefined) {
      const entries = new Set<number>()
      for (; edge < end; edge += ITEMS_PER_EDGE) {
        // The name of an edge to an array element is its index as a string.
        const slot = Number(strings[edges[edge + edgeNameFieldIndex]]) - headerLength - buckets
        if (edges[edge + edgeTypeFieldIndex] === internalEdge && slot >= 0) {
          entries.add(Math.floor(slot / entryLength))
        }
      }
      size += entries.size
    }
    edge = end
  }
  return size
}

export const readCollectionSize = async (path: string, kind: CollectionKind): Promise<number> =>
  getCollectionSize(await prepareHeapSnapshot(path, { parseStrings: true }), kind)
