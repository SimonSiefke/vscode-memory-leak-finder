import { DevtoolsProtocolHeapProfiler as HeapProfiler, DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import type { PropertyDescriptor, Session } from '../Types/Types.ts'

type Kind = 'Map' | 'Set'

interface History {
  readonly firstRun: number
  readonly id: number
  readonly keyRuns: WeakMap<object, number>
  readonly sizes: number[]
}

interface Tracker {
  readonly histories: WeakMap<object, History>
  nextId: number
}

export interface CollectionRow {
  readonly delta: number
  readonly firstRun: number
  readonly id: number
  readonly kind: Kind
  readonly oldestSampledKeyRun: number | null
  readonly size: number
  readonly sizes: readonly number[]
}

// Runs in the inspected realm. Keep only scalar histories and weak keys.
// Object references, primitive keys and values never cross the inspector boundary.
export function sampleCollections(this: Tracker, collections: object[], kind: Kind, run: number, report = true): CollectionRow[] {
  const prototype = kind === 'Map' ? Map.prototype : Set.prototype
  const getSize = Object.getOwnPropertyDescriptor(prototype, 'size')!.get!
  const rows: CollectionRow[] = []
  for (const collection of collections) {
    let size: number
    try {
      size = Reflect.apply(getSize, collection, [])
    } catch {
      // Subclass prototypes and proxies may lack the native collection slots.
      continue
    }
    let history = this.histories.get(collection)
    if (!history) {
      history = { firstRun: run, id: this.nextId++, keyRuns: new WeakMap(), sizes: [] }
      this.histories.set(collection, history)
    }
    history.sizes[run - history.firstRun] = size
    let oldestSampledKeyRun: number | null = null
    // Bound the work even for very large caches. Do not invoke user iterators.
    const keys: Iterator<unknown> = Reflect.apply(prototype.keys, collection, [])
    for (let i = 0; i < Math.min(size, 16); i++) {
      const key = keys.next().value
      if ((typeof key === 'object' && key !== null) || typeof key === 'function') {
        const firstSeen = history.keyRuns.get(key) ?? run
        history.keyRuns.set(key, firstSeen)
        oldestSampledKeyRun = Math.min(oldestSampledKeyRun ?? run, firstSeen)
      }
    }
    const { id, firstRun, sizes } = history
    const delta = size - sizes[0]
    if (report && (firstRun === 0 ? delta > 0 : size > 0)) {
      rows.push({ delta, firstRun, id, kind, oldestSampledKeyRun, size, sizes })
    }
  }
  return rows
}

// Resolve candidate IDs only after the snapshot, so the inspector's own result
// array does not become a shorter retaining path than the application owner.
function selectCollections(this: Tracker, collections: object[], ids: number[]) {
  const wanted = new Set(ids)
  const selected: Record<number, object> = Object.create(null)
  for (const collection of collections) {
    const history = this.histories.get(collection)
    if (history && wanted.has(history.id)) selected[history.id] = collection
  }
  return selected
}

const withCollections = async <T>(session: Session, kind: Kind, callback: (arrayId: string, group: string) => Promise<T>): Promise<T> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await Runtime.evaluate(session, { expression: kind + '.prototype', objectGroup, returnByValue: false })
    const { objects } = await Runtime.queryObjects(session, { objectGroup, prototypeObjectId: prototype.objectId })
    return await callback(objects.objectId, objectGroup)
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
}

export const sample = async (session: Session, trackerId: string, run: number, report = false): Promise<CollectionRow[]> => {
  const rows: CollectionRow[] = []
  for (const kind of ['Map', 'Set'] as const) {
    const result = await withCollections<CollectionRow[]>(session, kind, (objectId, objectGroup) =>
      Runtime.callFunctionOn(session, {
        arguments: [{ objectId }, { value: kind }, { value: run }, { value: report }],
        functionDeclaration: sampleCollections.toString(),
        objectGroup,
        objectId: trackerId,
        returnByValue: true,
      }),
    )
    for (const row of result) rows.push(row)
  }
  return rows
}

export const getHeapIds = async (session: Session, trackerId: string, rows: readonly CollectionRow[]): Promise<Map<number, string>> => {
  const heapIds = new Map<number, string>()
  for (const kind of ['Map', 'Set'] as const) {
    const ids = rows.filter((row) => row.kind === kind).map((row) => row.id)
    if (!ids.length) continue
    await withCollections(session, kind, async (objectId, objectGroup) => {
      const selected = await Runtime.callFunctionOn(session, {
        arguments: [{ objectId }, { value: ids }],
        functionDeclaration: selectCollections.toString(),
        objectGroup,
        objectId: trackerId,
        returnByValue: false,
      })
      const properties = await Runtime.getProperties(session, { objectId: selected.objectId, ownProperties: true, generatePreview: false })
      const descriptors: PropertyDescriptor[] = Array.isArray(properties) ? properties : properties.result
      for (const { name, value } of descriptors) {
        if (!value?.objectId) continue
        const { heapSnapshotObjectId } = await HeapProfiler.getHeapObjectId(session, { objectId: value.objectId })
        if (Number(heapSnapshotObjectId) > 0) heapIds.set(Number(name), String(heapSnapshotObjectId))
      }
    })
  }
  return heapIds
}
