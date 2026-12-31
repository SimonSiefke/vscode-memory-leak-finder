import type { CleanedNode, Snapshot } from '../Snapshot/Snapshot.ts'
import { createEdgeMap } from '../CreateEdgeMap/CreateEdgeMap.ts'
import { createGetEdgeName } from '../GetSnapshotEdgeName/GetSnapshotEdgeName.ts'
import * as IgnoredHeapSnapshotEdges from '../IgnoredHeapSnapshotEdges/IgnoredHeapSnapshotEdges.ts'

export interface ClosureNode extends CleanedNode {
  readonly contextNodeCount: number
}

const ignoredEdges: ReadonlySet<string | number> = new Set(IgnoredHeapSnapshotEdges.ignoredHeapSnapshotEdges)
const { compare } = new Intl.Collator()

const compareClosure = (a: ClosureNode, b: ClosureNode): number => {
  return b.contextNodeCount - a.contextNodeCount || compare(a.name, b.name)
}

export const getNamedClosureCountFromHeapSnapshotInternal = (snapshot: Snapshot): readonly ClosureNode[] => {
  const { edges, meta, nodes, strings } = snapshot
  const { edge_fields, node_fields, node_types } = meta
  const itemsPerNode = node_fields.length
  const itemsPerEdge = edge_fields.length
  const typeOffset = node_fields.indexOf('type')
  const nameOffset = node_fields.indexOf('name')
  const idOffset = node_fields.indexOf('id')
  const edgeCountOffset = node_fields.indexOf('edge_count')
  const toNodeOffset = edge_fields.indexOf('to_node')
  const closureType = node_types[0].indexOf('closure')
  const edgeMap = createEdgeMap(nodes, node_fields)
  const getEdgeName = createGetEdgeName(snapshot)

  const getContextOffset = (nodeOffset: number): number => {
    const start = edgeMap[nodeOffset / itemsPerNode] * itemsPerEdge
    const end = start + nodes[nodeOffset + edgeCountOffset] * itemsPerEdge
    for (let i = start; i < end; i += itemsPerEdge) {
      if (getEdgeName(i) === 'context') {
        return edges[i + toNodeOffset]
      }
    }
    return -1
  }

  const getImportantEdgeNames = (nodeOffset: number): readonly (string | number)[] => {
    const start = edgeMap[nodeOffset / itemsPerNode] * itemsPerEdge
    const end = start + nodes[nodeOffset + edgeCountOffset] * itemsPerEdge
    const names: (string | number)[] = []
    for (let i = start; i < end; i += itemsPerEdge) {
      const name = getEdgeName(i)
      if (!ignoredEdges.has(name)) {
        names.push(name)
      }
    }
    return names
  }

  const closures: ClosureNode[] = []
  for (let i = 0; i < nodes.length; i += itemsPerNode) {
    if (nodes[i + typeOffset] !== closureType) {
      continue
    }
    const contextOffset = getContextOffset(i)
    const contextNames = contextOffset === -1 ? [] : getImportantEdgeNames(contextOffset)
    closures.push({
      contextNodeCount: contextNames.length,
      id: nodes[i + idOffset],
      name: strings[nodes[i + nameOffset]] || contextNames.join(':').slice(0, 100),
      type: 'closure',
    })
  }
  return closures.toSorted(compareClosure)
}
