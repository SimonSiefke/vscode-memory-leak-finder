import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DevtoolsProtocolHeapProfiler, DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import { takeHeapSnapshot } from '../HeapSnapshot/HeapSnapshot.ts'
import { launchHeapSnapshotWorker } from '../LaunchHeapSnapshotWorker/LaunchHeapSnapshotWorker.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import { root } from '../Root/Root.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.SmallViewsPinningBuffers
export const targets = [TargetId.Browser, TargetId.Node, TargetId.Worker]
export const create = (session: Session) => [session] as const

interface View {
  readonly id: number
  readonly ownerId?: number
  readonly key?: string
  readonly global?: boolean
}

interface Candidate {
  readonly bytes: number
  readonly independent: boolean
  readonly path: readonly { name: string; property: string }[]
  readonly pathTruncated: boolean
  readonly shared: boolean
  readonly storeId: number
  readonly viewCount: number
  readonly views: readonly View[]
}

interface Range {
  readonly offset: number
  readonly end: number
  readonly possiblePool: boolean
}

// Read only the built-in accessors. A view may shadow byteLength, byteOffset
// or buffer, and evaluating its own getters can change the measured state.
const readRange = `function(expectedBytes) {
  if (!ArrayBuffer.isView(this)) return null
  const get = (prototype, key, receiver) => Object.getOwnPropertyDescriptor(prototype, key).get.call(receiver)
  let prototype = Object.getPrototypeOf(Uint8Array.prototype)
  let buffer
  try {
    buffer = get(prototype, 'buffer', this)
  } catch {
    prototype = DataView.prototype
    buffer = get(prototype, 'buffer', this)
  }
  if (get(ArrayBuffer.prototype, 'byteLength', buffer) !== expectedBytes) return null
  const offset = get(prototype, 'byteOffset', this)
  const end = offset + get(prototype, 'byteLength', this)
  // Node can add alignment padding to the configured slab size.
  const possiblePool = typeof Buffer === 'function' && expectedBytes >= Buffer.poolSize && expectedBytes <= Buffer.poolSize + 64 && !!Buffer.isBuffer?.(this)
  return { offset, end, possiblePool }
}`

const byId = async (session: Session, objectGroup: string, id: number) => {
  try {
    return await DevtoolsProtocolHeapProfiler.getObjectByHeapObjectId(session, { objectGroup, objectId: String(id) })
  } catch (error) {
    if (!/object is not available|could not find object/i.test(error instanceof Error ? error.message : String(error))) throw error
    return null
  }
}

// Some renderers refuse direct heap lookup of typed arrays. A snapshotted
// data property can still expose the view. Require the exact same heap ID,
// since an owner can replace or drop its view while we analyze the graph.
const viaOwner = async (session: Session, objectGroup: string, ref: View) => {
  if (!ref.ownerId || ref.key === undefined) return null
  const owner = ref.global
    ? await DevtoolsProtocolRuntime.evaluate(session, { expression: 'globalThis', objectGroup, returnByValue: false })
    : await byId(session, objectGroup, ref.ownerId)
  if (!owner?.objectId || owner.subtype === 'proxy') return null
  const view = await DevtoolsProtocolRuntime.callFunctionOn(session, {
    arguments: [{ value: ref.key }],
    functionDeclaration: 'function(key){const v=Object.getOwnPropertyDescriptor(this,key)?.value;return ArrayBuffer.isView(v) ? v : null}',
    objectGroup,
    objectId: owner.objectId,
    returnByValue: false,
  })
  if (!view?.objectId) return null
  const { heapSnapshotObjectId } = await DevtoolsProtocolHeapProfiler.getHeapObjectId(session, { objectId: view.objectId })
  return Number(heapSnapshotObjectId) === ref.id ? view : null
}

const resolveRange = async (session: Session, objectGroup: string, ref: View, bytes: number): Promise<Range | null> => {
  const view = (await byId(session, objectGroup, ref.id)) ?? (await viaOwner(session, objectGroup, ref))
  if (!view?.objectId) return null
  return DevtoolsProtocolRuntime.callFunctionOn(session, {
    arguments: [{ value: bytes }],
    functionDeclaration: readRange,
    objectGroup,
    objectId: view.objectId,
    returnByValue: true,
  })
}

const coverage = async (session: Session, views: readonly View[], bytes: number) => {
  const ranges: Range[] = []
  for (let index = 0; index < views.length; index += 32) {
    const objectGroup = ObjectGroupId.create()
    try {
      const batch = views.slice(index, index + 32)
      // Let every handle request settle before releasing its group, even on failure.
      const results = await Promise.allSettled(batch.map((view) => resolveRange(session, objectGroup, view, bytes)))
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason
        if (!result.value) return null
        ranges.push(result.value)
      }
    } finally {
      await releaseObjectGroup(session, objectGroup)
    }
  }
  let coveredBytes = 0
  let end = 0
  for (const range of ranges.sort((a, b) => a.offset - b.offset)) {
    coveredBytes += Math.max(0, range.end - Math.max(range.offset, end))
    end = Math.max(end, range.end)
  }
  return { coveredBytes, possiblePool: ranges.some((range) => range.possiblePool) }
}

const classify = (store: Pick<Candidate, 'shared' | 'independent'>, result: Awaited<ReturnType<typeof coverage>>) => {
  if (store.shared) return 'shared'
  if (!result) return 'unknown'
  if (result.possiblePool) return 'possiblePool'
  if (store.independent) return 'independent'
  return 'pinned'
}

const analyze = async (session: Session, path: string) => {
  await using rpc = await launchHeapSnapshotWorker()
  const { candidates, omittedStores }: { candidates: Candidate[]; omittedStores: number } = await rpc.invoke(
    'HeapSnapshot.readBufferViewOwners',
    path,
  )
  const stores = []
  let pinnedBytes = 0
  for (const { views, ...store } of candidates) {
    const result = views.length ? await coverage(session, views, store.bytes) : null
    if (result && result.coveredBytes > store.bytes / 8) continue
    const status = classify(store, result)
    const uncoveredBytes = result ? store.bytes - result.coveredBytes : null
    if (status === 'pinned' && uncoveredBytes !== null) pinnedBytes += uncoveredBytes
    stores.push({ ...store, coveredBytes: result?.coveredBytes ?? null, status, uncoveredBytes })
  }
  return { omittedStores, pinnedBytes, stores }
}

// Snapshot first so inspector references cannot create retaining paths.
// Resolve the exact snapshotted views before releasing the profiler's ID table.
const capture = async (session: Session) => {
  const path = join(root, '.vscode-heapsnapshots', `small-views-${randomUUID()}.json`)
  await DevtoolsProtocolHeapProfiler.enable(session)
  try {
    await takeHeapSnapshot(session, path, { reportProgress: false })
    return await analyze(session, path)
  } finally {
    await Promise.all([rm(path, { force: true }), DevtoolsProtocolHeapProfiler.disable(session, {})])
  }
}

export const start = capture
export const stop = capture

type Capture = Awaited<ReturnType<typeof capture>>
export const compare = (before: Capture, after: Capture) => ({ before, after, delta: after.pinnedBytes - before.pinnedBytes })

// Intentional arenas and partial coverage make this a diagnostic estimate.
export const isLeak = () => false
