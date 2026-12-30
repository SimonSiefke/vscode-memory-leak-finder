import { computeHeapSnapshotIndices } from '../ComputeHeapSnapshotIndices/ComputeHeapSnapshotIndices.ts'
import { createStringValueResolver } from '../GetConcatenatedStringsFromHeapSnapshotInternal/GetConcatenatedStringsFromHeapSnapshotInternal.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

// Avoid returning inline source, credentials, query strings or fragments.
export const groupUrl = (value: string | null) => {
  if (!value) return '(unresolved)'
  if (value.startsWith('data:')) return 'data:'
  try {
    const url = new URL(value)
    if (url.protocol === 'file:') return 'file://' + url.host + url.pathname
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin + url.pathname
    return url.protocol
  } catch {
    return '(unresolved)'
  }
}

export const getEsmModuleGrowth = (snapshot: Snapshot) => {
  const { meta, nodes, strings, edges } = snapshot
  const fields = computeHeapSnapshotIndices(meta.node_types, meta.node_fields, meta.edge_types, meta.edge_fields)
  const { ITEMS_PER_NODE: width, ITEMS_PER_EDGE: stride, nameFieldIndex: name, typeFieldIndex: type } = fields
  const groups = new Map<string, number>()
  let count = 0
  let cursor = 0
  let resolve: ReturnType<typeof createStringValueResolver> | undefined
  for (let node = 0; node < nodes.length; node += width) {
    const start = cursor
    cursor += nodes[node + fields.edgeCountFieldIndex] * stride
    if (nodes[node + type] !== fields.objectTypeIndex || strings[nodes[node + name]] !== 'ModuleWrap') continue
    // Require V8's source text module link. A synthetic CommonJS or builtin
    // wrapper (and user classes named ModuleWrap) must not count.
    let source = false
    let url: string | null = null
    for (let edge = start; edge < cursor; edge += stride) {
      const kind = fields.edgeTypes[edges[edge + fields.edgeTypeFieldIndex]]
      const target = edges[edge + fields.edgeToNodeFieldIndex]
      if (kind === 'internal' && strings[nodes[target + name]] === 'system / SourceTextModule') source = true
      if (kind === 'property' && strings[edges[edge + fields.edgeNameFieldIndex]] === 'url') {
        if (fields.nodeTypes[nodes[target + type]] === 'string') url = strings[nodes[target + name]]
        else {
          resolve ??= createStringValueResolver(snapshot, 8192)
          url = resolve(target / width)
        }
      }
    }
    if (!source) continue
    const key = groupUrl(url)
    groups.set(key, (groups.get(key) ?? 0) + 1)
    count++
  }
  return { count, groups: [...groups].map(([url, count]) => ({ url, count })) }
}

export const readEsmModuleGrowth = async (path: string) => getEsmModuleGrowth(await prepareHeapSnapshot(path, { parseStrings: true }))
