import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

export const getFinalizationRegistryHoldings = (snapshot: Snapshot) => {
  const { meta, nodes, strings, edges, node_count: count } = snapshot
  const fields = computeHeapSnapshotIndices(meta.node_types, meta.node_fields, meta.edge_types, meta.edge_fields)
  const { ITEMS_PER_NODE: width, ITEMS_PER_EDGE: stride } = fields
  const type = (node: number) => fields.nodeTypes[nodes[node * width + fields.typeFieldIndex]]
  const isCell = (node: number) =>
    (type(node) === 'hidden' || type(node) === 'native') && strings[nodes[node * width + fields.nameFieldIndex]] === 'system / WeakCell'
  const edgeType = (edge: number) => fields.edgeTypes[edges[edge + fields.edgeTypeFieldIndex]]
  const target = (edge: number) => edges[edge + fields.edgeToNodeFieldIndex] / width

  const first = new Uint32Array(count + 1)
  const cells = new Map<number, { registry: number; holdingEdge: number }>()
  for (let node = 0; node < count; node++) {
    first[node + 1] = first[node] + stride * nodes[node * width + fields.edgeCountFieldIndex]
    if (!isCell(node)) continue
    // V8 exposes the registry as hidden slot 0. The holding can be in slot
    // 1 or 2. Ignore links to adjacent cells, weak targets and unregister tokens.
    let registry = -1
    let holdingEdge = -1
    for (let edge = first[node]; edge < first[node + 1]; edge += stride) {
      if (edgeType(edge) !== 'hidden') continue
      const slot = edges[edge + fields.edgeNameFieldIndex]
      const child = target(edge)
      if (slot === 0 && type(child) === 'object') registry = child
      if ((slot === 1 || slot === 2) && !isCell(child)) holdingEdge = edge
    }
    if (registry !== -1) cells.set(node, { registry, holdingEdge })
  }

  // Removing all holding edges together accounts for shared values once and
  // excludes any graph that also has an independent strong path from a root.
  const queue = new Uint32Array(count)
  const walk = (cut: boolean) => {
    const seen = new Uint8Array(count)
    if (!count) return seen
    seen[0] = 1
    queue[0] = 0
    let end = 1
    for (let i = 0; i < end; i++) {
      const node = queue[i]
      const skip = cut ? cells.get(node)?.holdingEdge : undefined
      for (let edge = first[node]; edge < first[node + 1]; edge += stride) {
        const kind = edgeType(edge)
        if (edge === skip || kind === 'weak' || (kind === 'shortcut' && node !== 0)) continue
        const child = target(edge)
        if (!seen[child]) {
          seen[child] = 1
          queue[end++] = child
        }
      }
    }
    return seen
  }
  const reachable = walk(false)
  const independent = walk(true)
  let retainedBytes = 0
  for (let node = 0; node < count; node++) {
    if (reachable[node] && !independent[node]) retainedBytes += nodes[node * width + fields.selfSizeFieldIndex]
  }
  let registrations = 0
  const registries = new Set<number>()
  const holdings = new Set<number>()
  for (const [node, { registry, holdingEdge }] of cells) {
    if (!reachable[node]) continue
    registrations++
    registries.add(registry)
    if (holdingEdge !== -1) holdings.add(target(holdingEdge))
  }
  return { registries: registries.size, registrations, distinctHoldings: holdings.size, retainedBytes }
}

export const readFinalizationRegistryHoldings = async (path: string) =>
  getFinalizationRegistryHoldings(await prepareHeapSnapshot(path, { parseStrings: true }))
