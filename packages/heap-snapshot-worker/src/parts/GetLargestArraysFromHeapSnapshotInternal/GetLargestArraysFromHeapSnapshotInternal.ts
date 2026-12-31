import type { Snapshot } from '../Snapshot/Snapshot.ts'
import { createEdgeMap } from '../CreateEdgeMap/CreateEdgeMap.ts'
import { getFirstIncomingEdges } from '../GetFirstIncomingEdges/GetFirstIncomingEdges.ts'
import { createGetEdgeName } from '../GetSnapshotEdgeName/GetSnapshotEdgeName.ts'

export interface ArrayWithCountAndName {
  readonly count: number
  readonly id: number
  readonly name: string
}

const compareCount = (a: ArrayWithCountAndName, b: ArrayWithCountAndName): number => {
  return b.count - a.count
}

export const getLargestArraysFromHeapSnapshotInternal = (snapshot: Snapshot): readonly ArrayWithCountAndName[] => {
  const { edges, meta, nodes, strings } = snapshot
  const { edge_fields, node_fields, node_types } = meta
  const itemsPerNode = node_fields.length
  const itemsPerEdge = edge_fields.length
  const typeOffset = node_fields.indexOf('type')
  const nameOffset = node_fields.indexOf('name')
  const idOffset = node_fields.indexOf('id')
  const edgeCountOffset = node_fields.indexOf('edge_count')
  const toNodeOffset = edge_fields.indexOf('to_node')
  const objectType = node_types[0].indexOf('object')
  const arrayNameIndex = strings.indexOf('Array')
  const edgeMap = createEdgeMap(nodes, node_fields)
  const firstEdges = getFirstIncomingEdges(snapshot)
  const getEdgeName = createGetEdgeName(snapshot)

  const getElementCount = (nodeOffset: number): number => {
    const start = edgeMap[nodeOffset / itemsPerNode] * itemsPerEdge
    const end = start + nodes[nodeOffset + edgeCountOffset] * itemsPerEdge
    for (let i = start; i < end; i += itemsPerEdge) {
      if (getEdgeName(i) === 'elements') {
        return nodes[edges[i + toNodeOffset] + edgeCountOffset]
      }
    }
    return 0
  }

  const arrays: ArrayWithCountAndName[] = []
  for (let i = 0; i < nodes.length; i += itemsPerNode) {
    if (nodes[i + typeOffset] !== objectType || nodes[i + nameOffset] !== arrayNameIndex) {
      continue
    }
    const count = getElementCount(i)
    if (count === 0) {
      continue
    }
    const firstEdge = firstEdges[i / itemsPerNode]
    const edgeName = firstEdge === -1 ? '' : String(getEdgeName(firstEdge))
    arrays.push({
      count,
      id: nodes[i + idOffset],
      name: edgeName || 'Array',
    })
  }
  return arrays.toSorted(compareCount)
}
