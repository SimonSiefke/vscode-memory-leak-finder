import { readFile } from 'node:fs/promises'
import type { GrowingFunction } from './types.ts'

export interface BunSnapshot {
  readonly snapshot: { readonly meta: { readonly node_fields: readonly string[]; readonly node_types: readonly any[] } }
  readonly nodes: readonly number[]
  readonly strings: readonly string[]
}

// Strings, code and object shapes also grow when something is compiled or cached.
const countedTypes = new Set(['closure', 'object', 'native', 'regexp', 'array'])

// Bun reuses up to 4096 `Tick` objects for process.nextTick(), and node:vm cleans up its weak references to contexts only
// when there are hundreds of them. The object that a WeakRef refers to is still counted when something else keeps it.
const ignoredNames = new Set(['Callee', 'Tick', 'WeakRef'])

/** Counts functions by name and other objects by class. JavaScriptCore snapshots don't have source locations. */
export const countObjects = ({ nodes, snapshot, strings }: BunSnapshot): ReadonlyMap<string, number> => {
  const { node_fields, node_types } = snapshot.meta
  const typeOffset = node_fields.indexOf('type')
  const nameOffset = node_fields.indexOf('name')
  const counts = new Map<string, number>()
  for (let index = 0; index < nodes.length; index += node_fields.length) {
    const type = node_types[typeOffset][nodes[index + typeOffset]]
    const name = strings[nodes[index + nameOffset]]
    if (!countedTypes.has(type) || name.startsWith('system /') || ignoredNames.has(name)) continue
    const key = type === 'closure' ? `${name || 'anonymous'}()` : name
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

export const compareObjects = (before: BunSnapshot, after: BunSnapshot, minCount: number): readonly GrowingFunction[] => {
  const countsBefore = countObjects(before)
  return [...countObjects(after)]
    .map(([name, count]) => ({ name, count, delta: count - (countsBefore.get(name) ?? 0) }))
    .filter((row) => row.delta >= minCount)
    .toSorted((a, b) => b.delta - a.delta)
}

const read = async (path: string): Promise<BunSnapshot> => JSON.parse(await readFile(path, 'utf8'))

export const compareBunSnapshots = async (beforePath: string, afterPath: string, minCount: number) =>
  compareObjects(await read(beforePath), await read(afterPath), minCount)
