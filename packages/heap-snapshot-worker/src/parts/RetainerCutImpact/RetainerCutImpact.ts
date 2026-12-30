import { buildRetainerGraph } from '../GetRetainerRiverAnalysis/GetRetainerRiverAnalysis.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

const MaximumTargets = 64
const MaximumCuts = 8
const MaximumPathLength = 32
const excludedProperties = new Set(['constructor', 'prototype', '__proto__'])

interface Field {
  readonly edgeIndex: number
  readonly owner: string
  readonly ownerId: number
  readonly property: string
  readonly weakCollectionOnPath: boolean
}

interface Impact {
  bytes: number
  objects: number
}

interface Cut {
  readonly fields: readonly (Field & { readonly alone: Impact })[]
  readonly impact: Impact
  readonly jointOnly: Impact
  readonly target: string
  readonly targetId: number
  readonly targetStillReachable: boolean
}

export interface RetainerCutReport {
  readonly candidateCount: number
  readonly considered: number
  readonly cuts: readonly Cut[]
  readonly survivorBytes: number
  readonly survivorCount: number
  readonly targetName: string
  readonly traversals: number
  readonly truncated: boolean
}

const baselineIds = async (beforePath: string) => {
  const snapshot = await prepareHeapSnapshot(beforePath, { parseStrings: false })
  const fields = snapshot.meta.node_fields
  const offset = fields.indexOf('id')
  if (offset < 0) throw new Error('retainer-cut-impact requires heap object IDs')
  const ids = new Set<number>()
  for (let i = offset; i < snapshot.nodes.length; i += fields.length) ids.add(snapshot.nodes[i])
  return ids
}

export const getRetainerCutImpact = (before: ReadonlySet<number>, after: Snapshot, targetName = ''): RetainerCutReport => {
  const { nodes, meta, strings, edges, node_count: nodeCount } = after
  const nodeWidth = meta.node_fields.length
  const edgeWidth = meta.edge_fields.length
  const idOffset = meta.node_fields.indexOf('id')
  const sizeOffset = meta.node_fields.indexOf('self_size')
  const typeOffset = meta.node_fields.indexOf('type')
  const nameOffset = meta.node_fields.indexOf('name')
  const edgeTypeOffset = meta.edge_fields.indexOf('type')
  const edgeNameOffset = meta.edge_fields.indexOf('name_or_index')
  if ([idOffset, sizeOffset, typeOffset, nameOffset, edgeTypeOffset, edgeNameOffset].includes(-1)) {
    throw new Error('retainer-cut-impact requires heap node and edge metadata')
  }
  const id = (node: number) => nodes[node * nodeWidth + idOffset]
  const name = (node: number) => strings[nodes[node * nodeWidth + nameOffset]] || '(anonymous)'
  const size = (node: number) => nodes[node * nodeWidth + sizeOffset]
  const nodeType = (node: number) => meta.node_types[typeOffset][nodes[node * nodeWidth + typeOffset]]
  const graph = buildRetainerGraph(after)
  const survivors: number[] = []
  const candidates: number[] = []
  let survivorBytes = 0
  for (let node = 1; node < nodeCount; node++) {
    if (!graph.reachable[node] || before.has(id(node))) continue
    survivors.push(node)
    survivorBytes += size(node)
    const type = nodeType(node)
    if (type !== 'object' && type !== 'closure' && type !== 'native') continue
    if (!targetName || targetName === name(node)) candidates.push(node)
  }
  // Dominator size is only a way to shortlist expensive targets. Actual
  // impact below counts newly unreachable survivors by shallow size once.
  candidates.sort((a, b) => graph.retainedSizes[b] - graph.retainedSizes[a] || id(a) - id(b))

  const nearestField = (node: number, parents: Uint32Array, parentEdges: Uint32Array): Field | undefined => {
    let field: Omit<Field, 'weakCollectionOnPath'> | undefined
    let weakCollectionOnPath = false
    for (let depth = 0; node && depth < MaximumPathLength; depth++) {
      const owner = parents[node]
      const edgeIndex = parentEdges[node]
      const offset = edgeIndex * edgeWidth
      const type = meta.edge_types[edgeTypeOffset][edges[offset + edgeTypeOffset]]
      const property = strings[edges[offset + edgeNameOffset]]
      if (name(owner) === 'WeakMap' || name(owner) === 'WeakSet' || (type === 'internal' && property?.includes('part of key'))) {
        weakCollectionOnPath = true
      }
      if (!field && owner && (type === 'property' || type === 'context') && property && !excludedProperties.has(property)) {
        // Keep walking so a weak collection above this field is also flagged.
        field = { edgeIndex, owner: name(owner).slice(0, 100), ownerId: id(owner), property: property.slice(0, 100) }
      }
      node = owner
    }
    return field && { ...field, weakCollectionOnPath }
  }

  // Reuse the traversal buffers. Three bits distinguish reachability after
  // skipping the first field, the alternate field, or both fields together.
  const queue = new Uint32Array(nodeCount)
  const parents = new Uint32Array(nodeCount)
  const parentEdges = new Uint32Array(nodeCount)
  const marks = new Uint8Array(nodeCount)
  let traversals = 0
  const visit = (bit: number, cut: number, otherCut = -1): void => {
    traversals++
    marks[0] |= bit
    queue[0] = 0
    let tail = 1
    for (let i = 0; i < tail; i++) {
      const source = queue[i]
      for (let offset = graph.outgoingOffsets[source]; offset < graph.outgoingOffsets[source + 1]; offset++) {
        const edge = graph.outgoingEdgeIndices[offset]
        const target = graph.outgoingTargets[offset]
        if (edge === cut || edge === otherCut || marks[target] & bit) continue
        marks[target] |= bit
        queue[tail++] = target
        if (bit === 1) {
          parents[target] = source
          parentEdges[target] = edge
        }
      }
    }
  }

  const cuts: Cut[] = []
  const seen = new Set<number>()
  let considered = 0
  for (const target of candidates.slice(0, MaximumTargets)) {
    if (cuts.length === MaximumCuts) break
    considered++
    const first = nearestField(target, graph.parent, graph.parentEdge)
    if (!first || seen.has(first.edgeIndex)) continue
    seen.add(first.edgeIndex)
    marks.fill(0)
    visit(1, first.edgeIndex)
    const alternate = marks[target] & 1 ? nearestField(target, parents, parentEdges) : undefined
    if (alternate) {
      visit(2, alternate.edgeIndex)
      visit(4, first.edgeIndex, alternate.edgeIndex)
    }
    const alone = { bytes: 0, objects: 0 }
    const alternateAlone = { bytes: 0, objects: 0 }
    const jointOnly = { bytes: 0, objects: 0 }
    const impact = { bytes: 0, objects: 0 }
    const cutBit = alternate ? 4 : 1
    for (const node of survivors) {
      const flags = marks[node]
      if (!(flags & 1)) {
        alone.bytes += size(node)
        alone.objects++
      }
      if (alternate && !(flags & 2)) {
        alternateAlone.bytes += size(node)
        alternateAlone.objects++
      }
      if (!(flags & cutBit)) {
        impact.bytes += size(node)
        impact.objects++
        if ((flags & 3) === 3) {
          jointOnly.bytes += size(node)
          jointOnly.objects++
        }
      }
    }
    const fields = [{ ...first, alone }]
    if (alternate) fields.push({ ...alternate, alone: alternateAlone })
    cuts.push({
      fields,
      impact,
      jointOnly,
      target: name(target).slice(0, 100),
      targetId: id(target),
      targetStillReachable: Boolean(marks[target] & cutBit),
    })
  }
  cuts.sort((a, b) => b.impact.bytes - a.impact.bytes || b.jointOnly.bytes - a.jointOnly.bytes || a.targetId - b.targetId)
  return {
    candidateCount: candidates.length,
    considered,
    cuts,
    survivorBytes,
    survivorCount: survivors.length,
    targetName,
    traversals,
    truncated: considered < candidates.length,
  }
}

export const compareRetainerCutImpact = async (beforePath: string, afterPath: string, targetName = ''): Promise<RetainerCutReport> => {
  const before = await baselineIds(beforePath)
  const after = await prepareHeapSnapshot(afterPath, { parseStrings: true })
  return getRetainerCutImpact(before, after, targetName)
}
