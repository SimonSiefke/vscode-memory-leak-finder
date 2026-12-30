import { buildRetainerGraph } from '../GetRetainerRiverAnalysis/GetRetainerRiverAnalysis.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

export interface Owner {
  readonly path: readonly string[]
  readonly retainedBytes: number
}

export const resolveCollectionOwners = (snapshot: Snapshot, heapIds: readonly string[]): Record<string, Owner> => {
  const { meta, nodes, strings, edges } = snapshot
  const nodeWidth = meta.node_fields.length
  const edgeWidth = meta.edge_fields.length
  const id = meta.node_fields.indexOf('id')
  const name = meta.node_fields.indexOf('name')
  const edgeType = meta.edge_fields.indexOf('type')
  const edgeName = meta.edge_fields.indexOf('name_or_index')
  const wanted = new Set(heapIds)
  const owners: Record<string, Owner> = Object.create(null)
  const graph = buildRetainerGraph(snapshot)
  for (let node = 1; node < snapshot.node_count; node++) {
    const heapId = String(nodes[node * nodeWidth + id])
    if (!wanted.has(heapId) || !graph.reachable[node]) continue
    const path: string[] = []
    for (let current = node; current !== 0; current = graph.parent[current]) {
      const source = strings[nodes[graph.parent[current] * nodeWidth + name]] || '(root)'
      const edge = graph.parentEdge[current] * edgeWidth
      const type = meta.edge_types[0][edges[edge + edgeType]]
      const key = edges[edge + edgeName]
      const property = type === 'element' || type === 'hidden' ? '[' + key + ']' : strings[key] || type
      path.push(source + '.' + property)
    }
    owners[heapId] = { path: path.reverse(), retainedBytes: graph.retainedSizes[node] }
  }
  return owners
}

export const getCollectionOwners = async (path: string, heapIds: readonly string[]) => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return resolveCollectionOwners(snapshot, heapIds)
}
