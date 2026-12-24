import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareObjects, countObjects, type BunSnapshot } from '../src/compareBunSnapshots.ts'

const types = ['object', 'closure', 'string', 'object shape', 'native']

const createSnapshot = (nodes: readonly (readonly [string, string])[]): BunSnapshot => {
  const strings = [...new Set(nodes.map(([, name]) => name))]
  return {
    snapshot: { meta: { node_fields: ['type', 'name', 'id'], node_types: [types, 'string', 'number'] } },
    nodes: nodes.flatMap(([type, name], index) => [types.indexOf(type), strings.indexOf(name), index]),
    strings,
  }
}

test('counts functions by name and objects by class', () => {
  const snapshot = createSnapshot([
    ['closure', 'onAbort'],
    ['closure', 'onAbort'],
    ['closure', ''],
    ['object', 'Timeout'],
    ['native', 'AbortSignal'],
  ])
  assert.deepEqual(Object.fromEntries(countObjects(snapshot)), { 'onAbort()': 2, 'anonymous()': 1, Timeout: 1, AbortSignal: 1 })
})

test('ignores strings, shapes and objects that Bun reuses', () => {
  const snapshot = createSnapshot([
    ['string', 'text'],
    ['object shape', 'Structure'],
    ['object', 'system / Butterfly'],
    ['object', 'Tick'],
    ['object', 'WeakRef'],
  ])
  assert.equal(countObjects(snapshot).size, 0)
})

test('reports what grew by at least the number of cycles, largest first', () => {
  const many = (count: number, type: string, name: string) => Array.from({ length: count }, () => [type, name] as const)
  const before = createSnapshot([...many(2, 'closure', 'onAbort'), ...many(3, 'object', 'Socket')])
  const after = createSnapshot([...many(5, 'closure', 'onAbort'), ...many(5, 'object', 'Socket'), ...many(4, 'object', 'Timeout')])
  assert.deepEqual(compareObjects(before, after, 3), [
    { name: 'Timeout', count: 4, delta: 4 },
    { name: 'onAbort()', count: 5, delta: 3 },
  ])
})
