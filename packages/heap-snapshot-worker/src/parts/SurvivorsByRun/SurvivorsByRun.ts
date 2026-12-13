import { addOriginalSources, type ScriptInfo } from '../AddOriginalSources/AddOriginalSources.ts'
import { getLocationFieldOffsets } from '../GetLocationFieldOffsets/GetLocationFieldOffsets.ts'
import { getLocationKey } from '../GetLocationKey/GetLocationKey.ts'
import { buildRetainerPaths, getRetainerPath } from '../GetRetainerRiverAnalysis/GetRetainerRiverAnalysis.ts'
import * as HeapSnapshotState from '../HeapSnapshotState/HeapSnapshotState.ts'
import { prepareHeapSnapshot } from '../PrepareHeapSnapshot/PrepareHeapSnapshot.ts'
import type { Snapshot } from '../Snapshot/Snapshot.ts'

const MaximumLocations = 100

interface SurvivorGroup {
  readonly column: number
  count: number
  first: number
  intervals: number
  readonly line: number
  ordinal: number
  readonly scriptId: number
  readonly survivorCounts: number[]
}

const offsets = (snapshot: Snapshot) => {
  const fields = getLocationFieldOffsets(snapshot.meta.location_fields)
  const idOffset = snapshot.meta.node_fields.indexOf('id')
  if (idOffset < 0 || Object.values(fields).some((value) => value < 0)) {
    throw new Error('survivors-by-run requires heap node IDs and source locations')
  }
  return { ...fields, idOffset }
}

// Only keep an ID and its first checkpoint while a source-located object is
// still alive. This bounds memory by the live set even on a long run.
export const updateFirstSeen = (snapshot: Snapshot, previous: ReadonlyMap<number, number>, checkpoint: number): Map<number, number> => {
  const { idOffset, itemsPerLocation, objectIndexOffset } = offsets(snapshot)
  const current = new Map<number, number>()
  for (let i = 0; i < snapshot.locations.length; i += itemsPerLocation) {
    const id = snapshot.nodes[snapshot.locations[i + objectIndexOffset] + idOffset]
    current.set(id, previous.get(id) ?? checkpoint)
  }
  return current
}

export const getSurvivorsByRun = async (
  snapshot: Snapshot,
  previous: ReadonlyMap<number, number>,
  checkpoints: readonly number[],
  scripts: Readonly<Record<number, ScriptInfo>>,
) => {
  const { columnOffset, idOffset, itemsPerLocation, lineOffset, objectIndexOffset, scriptIdOffset } = offsets(snapshot)
  const { locations, meta, nodes, strings } = snapshot
  const stride = meta.node_fields.length
  const nameOffset = meta.node_fields.indexOf('name')
  const paths = buildRetainerPaths(snapshot)
  const groups = new Map<string, SurvivorGroup>()
  const finalIndex = checkpoints.length - 1
  let survivors = 0
  for (let i = 0; i < locations.length; i += itemsPerLocation) {
    const node = locations[i + objectIndexOffset]
    const ordinal = node / stride
    const birth = previous.get(nodes[node + idOffset]) ?? finalIndex
    if (birth === 0 || !paths.reachable[ordinal]) continue
    const scriptId = locations[i + scriptIdOffset]
    const line = locations[i + lineOffset]
    const column = locations[i + columnOffset]
    const key = getLocationKey(scriptId, line, column)
    let group = groups.get(key)
    if (!group) {
      group = { column, count: 0, first: birth, intervals: 0, line, ordinal, scriptId, survivorCounts: Array(finalIndex).fill(0) }
      groups.set(key, group)
    }
    if (birth < group.first) {
      group.first = birth
      group.ordinal = ordinal
    }
    if (group.survivorCounts[birth - 1]++ === 0) group.intervals++
    group.count++
    survivors++
  }
  const ranked = [...groups.values()]
    .sort((a, b) => b.intervals - a.intervals || a.first - b.first || b.count - a.count || a.ordinal - b.ordinal)
    .slice(0, MaximumLocations)
  const mapped = await addOriginalSources(
    ranked.map(({ column, count, line, ordinal, scriptId }) => ({
      column,
      count,
      delta: count,
      line,
      name: strings[nodes[ordinal * stride + nameOffset]] || 'anonymous',
      scriptId,
    })),
    scripts,
    false,
  )
  const rows = ranked.map(({ count, intervals, ordinal, survivorCounts }, index) => {
    const location = mapped[index]
    const path = getRetainerPath(snapshot, paths, ordinal)
    return {
      count,
      intervals,
      name: location.name,
      originalLocation: location.originalLocation,
      originalName: location.originalName,
      path: path.slice(-32).map(({ property, sourceName }) => ({ property: property.slice(0, 100), sourceName: sourceName.slice(0, 100) })),
      pathTruncated: path.length > 32,
      representativeId: nodes[ordinal * stride + idOffset],
      sourceLocation: `${location.url || 'script ' + location.scriptId}:${location.line + 1}:${location.column + 1}`,
      survivorCounts,
    }
  })
  return { checkpoints, locationCount: groups.size, rows, survivors }
}

const takeFirstSeen = (path: string, checkpoint: number): Map<number, number> => {
  if (checkpoint === 0) return new Map()
  const previous = HeapSnapshotState.get<Map<number, number>>(path)
  if (!previous) throw new Error('survivors-by-run lost its previous checkpoint')
  return previous
}

export const recordSurvivorCheckpoint = async (path: string, checkpoint: number): Promise<void> => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: false })
  HeapSnapshotState.set(path, updateFirstSeen(snapshot, takeFirstSeen(path, checkpoint), checkpoint))
}

export const finishSurvivorsByRun = async (path: string, checkpoints: readonly number[], scripts: Readonly<Record<number, ScriptInfo>>) => {
  const snapshot = await prepareHeapSnapshot(path, { parseStrings: true })
  return getSurvivorsByRun(snapshot, takeFirstSeen(path, checkpoints.length - 1), checkpoints, scripts)
}
