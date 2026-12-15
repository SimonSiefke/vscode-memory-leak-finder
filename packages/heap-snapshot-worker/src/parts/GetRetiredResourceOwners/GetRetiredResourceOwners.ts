import { buildRetainerGraph } from '../GetRetainerRiverAnalysis/GetRetainerRiverAnalysis.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

export interface RetiredResource {
  readonly id: string
  readonly run: number
}

export interface Owner {
  readonly resource: string
  readonly retiredAtRun: number
  readonly owner: string
  readonly ownerId: number
  readonly field: string
  readonly path: readonly string[]
}

const resourceField = /^_?(uri|resource|documentUri|resourceUri|fileName|filePath|path|fsPath|id)$/i
const ownerPattern = /document|model|diagnostic|watcher|schema|cache/i
const cachePattern = /schema|cache/i
const excluded = /history|recentFiles|undoRedo|logger|logEntries|messages|logBuffer|\blogs?\b/i

// Only match a complete fixture ID or the final component of an absolute path
// or file URI. No substring matching against document text or log messages.
const getId = (value: string): string => {
  if (!/^(?:file:\/\/|[a-z]:[\\/]|\/)/i.test(value)) return value
  const path = value.split(/[?#]/, 1)[0]
  const basename = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  try {
    return decodeURIComponent(basename)
  } catch {
    return basename
  }
}

export const resolveRetiredResourceOwners = (snapshot: Snapshot, resources: readonly RetiredResource[]) => {
  const { meta, nodes, strings, edges } = snapshot
  const retired = new Map(resources.map(({ id, run }) => [id, run]))
  const matches = new Map<number, string>()
  for (const [index, text] of strings.entries()) {
    const id = getId(text)
    if (retired.has(id)) matches.set(index, id)
  }
  const owners: Owner[] = []
  const caches: Owner[] = []
  if (!matches.size) return { owners, caches, ownerCount: 0, cacheCount: 0 }

  const graph = buildRetainerGraph(snapshot)
  const width = meta.node_fields.length
  const idOffset = meta.node_fields.indexOf('id')
  const nameOffset = meta.node_fields.indexOf('name')
  const typeOffset = meta.node_fields.indexOf('type')
  const nodeType = (node: number) => meta.node_types[0][nodes[node * width + typeOffset]]
  const nodeName = (node: number) => strings[nodes[node * width + nameOffset]] || '(root)'
  const edgeWidth = meta.edge_fields.length
  const edgeTypeOffset = meta.edge_fields.indexOf('type')
  const edgeNameOffset = meta.edge_fields.indexOf('name_or_index')
  const edgeType = (edge: number) => meta.edge_types[0][edges[edge * edgeWidth + edgeTypeOffset]]
  const edgeName = (edge: number) => edges[edge * edgeWidth + edgeNameOffset]
  const property = (edge: number) => {
    const type = edgeType(edge)
    if (type === 'hidden' || type === 'element') return '[]'
    const name = strings[edgeName(edge)] || type
    return /[\\/]/.test(name) ? '[path]' : name.slice(0, 100)
  }

  const seen = new Set<string>()
  const record = (owner: number, field: string, resource: string, valueType = '') => {
    const key = owner + ':' + resource
    if (seen.has(key)) return
    const name = nodeName(owner)
    const label = [name, property(graph.parentEdge[owner]), nodeName(graph.parent[owner]), valueType].join(' ')
    if (!ownerPattern.test(label)) return
    const path: string[] = []
    for (let current = owner; current && path.length < 24; current = graph.parent[current]) {
      path.push(nodeName(graph.parent[current]).slice(0, 100) + '.' + property(graph.parentEdge[current]))
    }
    if (excluded.test(label) || path.some((part) => excluded.test(part))) return
    seen.add(key)
    const group = cachePattern.test(label) ? caches : owners
    group.push({
      owner: name,
      ownerId: nodes[owner * width + idOffset],
      field,
      path: path.reverse(),
      resource,
      retiredAtRun: retired.get(resource)!,
    })
  }

  // Include URI objects whose path points to a matching string. A URI alone
  // is never evidence of a surviving model.
  const references = new Map<number, string>()
  for (let node = 1; node < snapshot.node_count; node++) {
    const match = matches.get(nodes[node * width + nameOffset])
    if (!match || nodeType(node) !== 'string') continue
    references.set(node, match)
    for (let i = graph.incomingOffsets[node]; i < graph.incomingOffsets[node + 1]; i++) {
      const source = graph.incomingSources[i]
      if (!/(?:uri$|^URL$|^Object$)/i.test(nodeName(source))) continue
      for (let j = graph.outgoingOffsets[source]; j < graph.outgoingOffsets[source + 1]; j++) {
        const edge = graph.outgoingEdgeIndices[j]
        if (graph.outgoingTargets[j] === node && edgeType(edge) === 'property' && /^_?(path|fsPath|href)$/i.test(property(edge))) {
          references.set(source, match)
        }
      }
    }
  }

  for (let source = 1; source < snapshot.node_count; source++) {
    if (!graph.reachable[source]) continue
    const type = nodeType(source)
    if (type !== 'object' && type !== 'array') continue
    const parent = graph.parent[source]
    const mapTable = type === 'array' && nodeName(parent) === 'Map' && property(graph.parentEdge[source]) === 'table'
    for (let i = graph.outgoingOffsets[source]; i < graph.outgoingOffsets[source + 1]; i++) {
      const target = graph.outgoingTargets[i]
      const edge = graph.outgoingEdgeIndices[i]
      const resource = references.get(target)
      if (mapTable && resource) record(parent, '[entry]', resource)
      if (edgeType(edge) !== 'property') continue
      if (resource && resourceField.test(property(edge))) {
        const uriWrapper = references.has(source) && /^_?(path|fsPath|href)$/i.test(property(edge))
        if (!uriWrapper) record(source, property(edge), resource)
      }
      // Schema registries may use a URI as an object property name.
      const key = matches.get(edgeName(edge))
      if (key && nodeType(target) === 'object') record(source, '[key]', key, nodeName(target))
    }
  }

  const oldest = (rows: Owner[]) => rows.sort((a, b) => a.retiredAtRun - b.retiredAtRun || a.ownerId - b.ownerId).slice(0, 100)
  return { owners: oldest(owners), caches: oldest(caches), ownerCount: owners.length, cacheCount: caches.length }
}

export const getRetiredResourceOwners = async (path: string, resources: readonly RetiredResource[]) => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return resolveRetiredResourceOwners(snapshot, resources)
}
