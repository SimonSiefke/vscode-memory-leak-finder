import type { CountItem, Snapshot } from '../Snapshot/Snapshot.ts'
import { getFirstIncomingEdges } from '../GetFirstIncomingEdges/GetFirstIncomingEdges.ts'
import { createGetEdgeName } from '../GetSnapshotEdgeName/GetSnapshotEdgeName.ts'
import * as SortCountMap from '../SortCountMap/SortCountMap.ts'

export interface NamedArrayLocation {
  readonly column: number
  readonly line: number
  readonly scriptId: number
  readonly sourceMapUrl: string
  readonly url: string
}

export interface NamedArrayCountItem extends CountItem {
  readonly locations: readonly NamedArrayLocation[]
}

export const getNamedArrayCountFromHeapSnapshotInternal = (snapshot: Snapshot): readonly NamedArrayCountItem[] => {
  const { meta, nodes, strings } = snapshot
  const itemsPerNode = meta.node_fields.length
  const nameOffset = meta.node_fields.indexOf('name')
  const idOffset = meta.node_fields.indexOf('id')
  const arrayNameIndex = strings.indexOf('Array')
  const firstEdges = getFirstIncomingEdges(snapshot)
  const getEdgeName = createGetEdgeName(snapshot)

  const arrays: number[] = []
  for (let i = 0; i < firstEdges.length; i++) {
    if (firstEdges[i] !== -1 && nodes[i * itemsPerNode + nameOffset] === arrayNameIndex) {
      arrays.push(i)
    }
  }
  // names with the same count are sorted by the lowest node id
  arrays.sort((a, b) => nodes[a * itemsPerNode + idOffset] - nodes[b * itemsPerNode + idOffset])

  const countMap: Record<string, number> = Object.create(null)
  for (const nodeIndex of arrays) {
    const name = String(getEdgeName(firstEdges[nodeIndex])) || 'Array'
    countMap[name] ||= 0
    countMap[name]++
  }
  const items = Object.entries(countMap).map(([name, count]) => ({ count, locations: [], name }))
  return SortCountMap.sortCountMap(items)
}
