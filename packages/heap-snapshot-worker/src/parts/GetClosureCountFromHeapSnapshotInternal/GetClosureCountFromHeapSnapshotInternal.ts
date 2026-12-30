import type { Snapshot } from '../Snapshot/Snapshot.ts'
import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'

const isContextName = (name: string): boolean => {
  // Node names contexts `system / Context`, Chromium `system / Context / scope @123`.
  return name === 'system / Context' || name.startsWith('system / Context /')
}

/**
 * Counts JS functions that close over state: functions whose `context` edge
 * points to a function, block or module context (`system / Context`).
 * Functions bound only to the native context (builtins, plain scripts) are
 * not counted.
 */
export const getClosureCountFromHeapSnapshotInternal = (snapshot: Snapshot): number => {
  const { edges, meta, nodes, strings } = snapshot
  const { edge_fields, edge_types, node_fields, node_types } = meta
  const {
    edgeCountFieldIndex,
    edgeNameFieldIndex,
    edgeToNodeFieldIndex,
    edgeTypeFieldIndex,
    ITEMS_PER_EDGE,
    ITEMS_PER_NODE,
    nameFieldIndex,
    typeFieldIndex,
  } = computeHeapSnapshotIndices(node_types, node_fields, edge_types, edge_fields)
  const closureTypeIndex = node_types[0].indexOf('closure')
  const internalEdgeTypeIndex = edge_types[0].indexOf('internal')
  const contextStringIndex = strings.indexOf('context')
  if (closureTypeIndex === -1 || internalEdgeTypeIndex === -1 || contextStringIndex === -1) {
    return 0
  }
  const isContextNameIndex = new Uint8Array(strings.length)
  for (let i = 0; i < strings.length; i++) {
    if (isContextName(strings[i])) {
      isContextNameIndex[i] = 1
    }
  }
  let count = 0
  let edgeIndex = 0
  for (let nodeIndex = 0; nodeIndex < nodes.length; nodeIndex += ITEMS_PER_NODE) {
    const edgeCount = nodes[nodeIndex + edgeCountFieldIndex]
    if (nodes[nodeIndex + typeFieldIndex] === closureTypeIndex) {
      const edgeEnd = edgeIndex + edgeCount * ITEMS_PER_EDGE
      for (let i = edgeIndex; i < edgeEnd; i += ITEMS_PER_EDGE) {
        if (edges[i + edgeTypeFieldIndex] === internalEdgeTypeIndex && edges[i + edgeNameFieldIndex] === contextStringIndex) {
          const contextNodeIndex = edges[i + edgeToNodeFieldIndex]
          if (isContextNameIndex[nodes[contextNodeIndex + nameFieldIndex]] === 1) {
            count++
          }
          break
        }
      }
    }
    edgeIndex += edgeCount * ITEMS_PER_EDGE
  }
  return count
}
