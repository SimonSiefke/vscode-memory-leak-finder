import type { CountItem, Snapshot } from '../Snapshot/Snapshot.ts'
import { createGetEdgeName } from '../GetSnapshotEdgeName/GetSnapshotEdgeName.ts'
import * as IgnoredConstructorScopeEdges from '../IgnoredConstructorScopeEdges/IgnoredConstructorScopeEdges.ts'

const ignoredEdges: ReadonlySet<string | number> = new Set(IgnoredConstructorScopeEdges.ignoredConstructorScopeEdges)

const isImportantScopeName = (name: string): boolean => {
  switch (name) {
    case '':
    case '(object properties)':
    case 'Array':
    case 'Set':
    case 'system / Context':
      return false
    default:
      return true
  }
}

/**
 * Finds for each node the first node that references it, and the edge of that reference.
 * A reference from the root node is only used when there is no other one.
 */
const getScopes = (snapshot: Snapshot, getEdgeName: (edgeOffset: number) => string | number) => {
  const { edges, meta, nodes } = snapshot
  const itemsPerNode = meta.node_fields.length
  const itemsPerEdge = meta.edge_fields.length
  const edgeCountOffset = meta.node_fields.indexOf('edge_count')
  const toNodeOffset = meta.edge_fields.indexOf('to_node')
  const nodeCount = nodes.length / itemsPerNode
  const scopeNodes = new Uint32Array(nodeCount)
  const scopeEdges = new Int32Array(nodeCount).fill(-1)
  let edgeOffset = 0
  for (let i = 0; i < nodeCount; i++) {
    const end = edgeOffset + nodes[i * itemsPerNode + edgeCountOffset] * itemsPerEdge
    for (; edgeOffset < end; edgeOffset += itemsPerEdge) {
      const toNode = edges[edgeOffset + toNodeOffset] / itemsPerNode
      if (scopeNodes[toNode] || ignoredEdges.has(getEdgeName(edgeOffset))) {
        continue
      }
      scopeNodes[toNode] = i
      scopeEdges[toNode] = edgeOffset
    }
  }
  return { scopeEdges, scopeNodes }
}

export const getNamedConstructorCountFromHeapSnapshotInternal = (snapshot: Snapshot, constructorName: string): readonly CountItem[] => {
  const { meta, nodes, strings } = snapshot
  const { node_fields, node_types } = meta
  const itemsPerNode = node_fields.length
  const typeOffset = node_fields.indexOf('type')
  const nameOffset = node_fields.indexOf('name')
  const objectType = node_types[0].indexOf('object')
  const constructorNameIndex = strings.indexOf(constructorName)
  if (constructorNameIndex === -1) {
    return []
  }
  const getEdgeName = createGetEdgeName(snapshot)
  const { scopeEdges, scopeNodes } = getScopes(snapshot, getEdgeName)

  const getNodeName = (nodeIndex: number): string => {
    return strings[nodes[nodeIndex * itemsPerNode + nameOffset]]
  }

  const getScopeEdgeName = (nodeIndex: number): string | number => {
    return scopeEdges[nodeIndex] === -1 ? '' : getEdgeName(scopeEdges[nodeIndex])
  }

  const getDetailedName = (nodeIndex: number): string => {
    const scopeNode = scopeNodes[nodeIndex]
    const name = `${getNodeName(scopeNode)}.${getScopeEdgeName(nodeIndex)}`
    const parentScopeName = getNodeName(scopeNodes[scopeNode])
    if (isImportantScopeName(parentScopeName)) {
      return `${parentScopeName}.${getScopeEdgeName(scopeNode)} -> ${name}`
    }
    return name
  }

  const countMap: Record<string, number> = Object.create(null)
  for (let i = 0; i < nodes.length; i += itemsPerNode) {
    if (nodes[i + typeOffset] === objectType && nodes[i + nameOffset] === constructorNameIndex) {
      const name = getDetailedName(i / itemsPerNode)
      countMap[name] ||= 0
      countMap[name]++
    }
  }
  return Object.entries(countMap).map(([name, count]) => ({ count, name }))
}
