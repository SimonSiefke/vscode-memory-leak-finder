import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

// V8 stores outstanding handlers as a linked list. Start at the promise's
// internal slot to exclude detached reactions and scheduled microtasks.
export const getPromiseReactionGrowth = ({ meta, nodes, edges, strings }: Snapshot) => {
  const fields = computeHeapSnapshotIndices(meta.node_types, meta.node_fields, meta.edge_types, meta.edge_fields)
  const { ITEMS_PER_NODE: width, ITEMS_PER_EDGE: stride, nameFieldIndex: name, typeFieldIndex: type } = fields
  // Chrome labels these V8 internals as native, Node labels them as hidden.
  const isReaction = (node: number) => {
    const kind = fields.nodeTypes[nodes[node + type]]
    return (kind === 'hidden' || kind === 'native') && strings[nodes[node + name]] === 'system / PromiseReaction'
  }
  const heads: number[] = []
  const next = new Map<number, number>()
  let cursor = 0
  for (let node = 0; node < nodes.length; node += width) {
    const start = cursor
    cursor += nodes[node + fields.edgeCountFieldIndex] * stride
    const reaction = isReaction(node)
    if (!reaction && nodes[node + type] !== fields.objectTypeIndex) continue
    for (let edge = start; edge < cursor; edge += stride) {
      const target = edges[edge + fields.edgeToNodeFieldIndex]
      if (!isReaction(target)) continue
      const kind = fields.edgeTypes[edges[edge + fields.edgeTypeFieldIndex]]
      if (reaction && kind === 'hidden') next.set(node, target)
      if (!reaction && kind === 'internal' && strings[edges[edge + fields.edgeNameFieldIndex]] === 'reactions_or_result') heads.push(target)
    }
  }
  const seen = new Set<number>()
  let largestChain = 0
  for (const head of heads) {
    let length = 0
    for (let node: number | undefined = head; node !== undefined && !seen.has(node); node = next.get(node)) {
      seen.add(node)
      length++
    }
    largestChain = Math.max(largestChain, length)
  }
  return { reactions: seen.size, promises: heads.length, largestChain }
}

export const readPromiseReactionGrowth = async (path: string) =>
  getPromiseReactionGrowth(await prepareHeapSnapshot(path, { parseStrings: true }))
