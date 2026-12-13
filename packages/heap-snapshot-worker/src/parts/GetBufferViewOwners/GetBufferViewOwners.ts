import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import { createEdgeMap } from '../CreateEdgeMap/CreateEdgeMap.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

const MinimumStoreBytes = 64 * 1024
const MaximumStores = 256
const MaximumViews = 4096

interface Store {
  readonly bytes: number
  readonly views: number[]
  shared: boolean
}

export const getBufferViewOwners = (snapshot: Snapshot) => {
  const { nodes, edges, strings, meta, node_count: count } = snapshot
  const fields = computeHeapSnapshotIndices(meta.node_types, meta.node_fields, meta.edge_types, meta.edge_fields)
  const { ITEMS_PER_NODE: width, ITEMS_PER_EDGE: stride, edgeTypes } = fields
  const first = createEdgeMap(nodes, meta.node_fields)
  const name = (node: number) => strings[nodes[node * width + fields.nameFieldIndex]]
  const id = (node: number) => nodes[node * width + fields.idFieldIndex]
  const target = (edge: number) => edges[edge + fields.edgeToNodeFieldIndex] / width
  const edgeName = (edge: number) => strings[edges[edge + fields.edgeNameFieldIndex]]
  const edgeType = (edge: number) => edgeTypes[edges[edge + fields.edgeTypeFieldIndex]]
  const end = (node: number) => (first[node] + nodes[node * width + fields.edgeCountFieldIndex]) * stride

  // Key by native backing node so wrappers sharing storage cannot multiply its footprint.
  const stores = new Map<number, Store>()
  const buffers = new Map<number, Store>()
  for (let node = 0; node < count; node++) {
    if (nodes[node * width + fields.typeFieldIndex] !== fields.objectTypeIndex) continue
    for (let edge = first[node] * stride; edge < end(node); edge += stride) {
      if (edgeType(edge) !== 'internal' || edgeName(edge) !== 'backing_store') continue
      const native = target(edge)
      if (nodes[native * width + fields.typeFieldIndex] !== fields.nativeTypeIndex) continue
      const bytes = nodes[native * width + fields.selfSizeFieldIndex]
      if (bytes < MinimumStoreBytes || name(native) !== 'system / JSArrayBufferData') continue
      const store = stores.get(native) ?? { bytes, shared: false, views: [] }
      store.shared ||= stores.has(native) || name(node) === 'SharedArrayBuffer'
      stores.set(native, store)
      buffers.set(node, store)
    }
  }

  // First collect views and shortest owner paths. Then omit every internal
  // view-to-buffer edge to check for other strong paths, even longer ones.
  const parent = new Int32Array(count).fill(-1)
  const via = new Uint32Array(count)
  const queue = new Uint32Array(count)
  const traverse = (cut: boolean) => {
    const seen = new Uint8Array(count)
    if (!count || !stores.size) return seen
    seen[0] = 1
    let length = 1
    for (let index = 0; index < length; index++) {
      const node = queue[index]
      for (let edge = first[node] * stride; edge < end(node); edge += stride) {
        const type = edgeType(edge)
        if (type === 'weak' || (type === 'shortcut' && node !== 0)) continue
        const child = target(edge)
        if (type === 'internal' && edgeName(edge) === 'buffer') {
          const store = buffers.get(child)
          if (store) {
            if (cut) continue
            store.views.push(node)
          }
        }
        if (seen[child]) continue
        seen[child] = 1
        if (!cut) {
          parent[child] = node
          via[child] = edge
        }
        queue[length++] = child
      }
    }
    return seen
  }
  traverse(false)
  const independent = traverse(true)
  const ownerPath = (view: number) => {
    const path = []
    let node = view
    for (; node > 0 && path.length < 24; node = parent[node]) {
      const edge = via[node]
      const type = edgeType(edge)
      const property = type === 'element' || type === 'hidden' ? `[${edges[edge + fields.edgeNameFieldIndex]}]` : edgeName(edge)
      path.push({ name: name(node).slice(0, 80), property: property.slice(0, 80) })
    }
    return { path: path.reverse(), pathTruncated: node > 0 }
  }

  const ranked = [...stores].filter(([, store]) => store.views.length > 0).sort((a, b) => b[1].bytes - a[1].bytes)
  let remaining = MaximumViews
  const candidates = ranked.slice(0, MaximumStores).map(([native, store]) => {
    // Partial coverage can falsely implicate a buffer. Skip the entire group instead.
    const views =
      !store.shared && store.views.length <= remaining
        ? store.views.map((view) => {
            const owner = parent[view]
            const edge = via[view]
            const kind = edgeType(edge)
            const key =
              kind === 'element' ? String(edges[edge + fields.edgeNameFieldIndex]) : kind === 'property' ? edgeName(edge) : undefined
            if (key === undefined || key.length > 512 || owner <= 0) return { id: id(view) }
            return { id: id(view), ownerId: id(owner), key, global: name(owner).includes('[JSGlobalObject]') }
          })
        : []
    remaining -= views.length
    return {
      ...ownerPath(store.views[0]),
      bytes: store.bytes,
      independent: !!independent[native],
      shared: store.shared,
      storeId: id(native),
      viewCount: store.views.length,
      views,
    }
  })
  return { candidates, omittedStores: ranked.length - candidates.length }
}

export const readBufferViewOwners = async (path: string) => getBufferViewOwners(await prepareHeapSnapshot(path, { parseStrings: true }))
