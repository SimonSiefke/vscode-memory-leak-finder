import { DevtoolsProtocolRuntime as Runtime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as MeasureId from '../MeasureId/MeasureId.ts'
import * as ObjectGroupId from '../ObjectGroupId/ObjectGroupId.ts'
import { releaseObjectGroup } from '../ReleaseObjectGroup/ReleaseObjectGroup.ts'
import type { Session } from '../Session/Session.ts'
import * as TargetId from '../TargetId/TargetId.ts'

export const id = MeasureId.UncachedModuleGrowth
export const targets = [TargetId.Node]
export const create = (session: Session) => [session] as const

// Serialized into Node. createRequire() can have a parent outside require.cache.
// A replaced entry can still have the same filename as its cached successor.
/* istanbul ignore next */
export const collect = (parents: readonly NodeJS.Module[], cache: NodeJS.Require['cache']) => {
  const seen = new Set<NodeJS.Module>()
  const files = new Map<string, { filename: string; count: number; parents: string[] }>()
  for (const parent of parents) {
    if (!Array.isArray(parent.children)) continue
    for (const child of parent.children) {
      if (!child?.loaded || !child.filename || cache[child.filename] === child) continue
      const filename = child.filename
      let row = files.get(filename)
      if (!row) {
        row = { filename, count: 0, parents: [] }
        files.set(filename, row)
      }
      if (!seen.has(child)) {
        seen.add(child)
        row.count++
      }
      const owner = parent.filename || parent.id
      if (owner && row.parents.length < 5 && !row.parents.includes(owner)) row.parents.push(owner)
    }
  }
  return { count: seen.size, files: [...files.values()] }
}

type Sample = ReturnType<typeof collect>
export const start = async (session: Session): Promise<Sample> => {
  const objectGroup = ObjectGroupId.create()
  try {
    const prototype = await Runtime.evaluate(session, {
      expression: "process.getBuiltinModule('node:module').Module.prototype",
      objectGroup,
    })
    const { objects } = await Runtime.queryObjects(session, { prototypeObjectId: prototype.objectId, objectGroup })
    return await Runtime.callFunctionOn(session, {
      objectId: objects.objectId,
      functionDeclaration: `function() { return (${collect.toString()})(this, process.getBuiltinModule('node:module')._cache) }`,
      objectGroup,
      returnByValue: true,
    })
  } finally {
    await releaseObjectGroup(session, objectGroup)
  }
}
export const stop = start
export const compare = (before: Sample, after: Sample) => {
  const counts = new Map(before.files.map((row) => [row.filename, row.count]))
  const growing = after.files
    .map(({ filename, count, parents }) => {
      const previous = counts.get(filename) ?? 0
      return { filename, parents, before: previous, after: count, delta: count - previous }
    })
    .filter((row) => row.delta > 0)
    .sort((a, b) => b.delta - a.delta)
  return { before: before.count, after: after.count, delta: after.count - before.count, growing }
}
type Report = ReturnType<typeof compare>
export const isLeak = (report: Report) => report.delta > 0
export const summary = (report: Report) =>
  [
    `Uncached CommonJS modules: ${report.before} → ${report.after}`,
    ...report.growing.slice(0, 10).map((row) => `+${row.delta} ${row.filename} via ${row.parents.join(', ')}`),
  ].join('\n')
