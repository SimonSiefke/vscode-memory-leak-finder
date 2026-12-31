import { expect, test } from '@jest/globals'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'
import { getLargestArraysFromHeapSnapshotInternal } from '../src/parts/GetLargestArraysFromHeapSnapshotInternal/GetLargestArraysFromHeapSnapshotInternal.ts'
import { getNamedArrayCountFromHeapSnapshotInternal } from '../src/parts/GetNamedArrayCountFromHeapSnapshotInternal/GetNamedArrayCountFromHeapSnapshotInternal.ts'
import { getNamedClosureCountFromHeapSnapshotInternal } from '../src/parts/GetNamedClosureCountFromHeapSnapshotInternal/GetNamedClosureCountFromHeapSnapshotInternal.ts'
import { getNamedConstructorCountFromHeapSnapshotInternal } from '../src/parts/GetNamedConstructorCountFromHeapSnapshotInternal/GetNamedConstructorCountFromHeapSnapshotInternal.ts'

type Edge = readonly [type: string, name: string | number, toNode: number]
type Node = readonly [type: string, name: string, edges?: readonly Edge[]]

const nodeTypes = ['hidden', 'array', 'object', 'closure', 'synthetic']
const edgeTypes = ['context', 'element', 'property', 'internal', 'hidden']

/** The id of a node is its index * 2 + 1 */
const createSnapshot = (items: readonly Node[]): Snapshot => {
  const strings: string[] = []
  const getStringIndex = (string: string): number => {
    if (!strings.includes(string)) {
      strings.push(string)
    }
    return strings.indexOf(string)
  }
  const nodes = items.flatMap(([type, name, edges = []], index) => [
    nodeTypes.indexOf(type),
    getStringIndex(name),
    index * 2 + 1,
    edges.length,
  ])
  const edges = items.flatMap(([, , nodeEdges = []]) =>
    nodeEdges.flatMap(([type, name, toNode]) => [
      edgeTypes.indexOf(type),
      typeof name === 'number' ? name : getStringIndex(name),
      toNode * 4,
    ]),
  )
  return {
    edge_count: edges.length / 3,
    edges: new Uint32Array(edges),
    extra_native_bytes: 0,
    locations: new Uint32Array(),
    meta: {
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [edgeTypes],
      location_fields: [],
      node_fields: ['type', 'name', 'id', 'edge_count'],
      node_types: [nodeTypes],
    },
    node_count: items.length,
    nodes: new Uint32Array(nodes),
    strings,
  }
}

const arraySnapshot = createSnapshot([
  [
    'synthetic',
    '',
    [
      ['property', 'items', 1],
      ['property', 'items', 2],
      ['element', 1, 3],
      ['property', 'ignoredSecondName', 1],
    ],
  ],
  ['object', 'Array', [['internal', 'elements', 4]]],
  ['object', 'Array', [['internal', 'elements', 5]]],
  ['object', 'Array'],
  ['array', '', [['element', 0, 6]]],
  [
    'array',
    '',
    [
      ['element', 0, 6],
      ['element', 1, 6],
    ],
  ],
  ['object', 'Item'],
])

test('getNamedArrayCountFromHeapSnapshotInternal - uses the first incoming edge as name', () => {
  expect(getNamedArrayCountFromHeapSnapshotInternal(arraySnapshot)).toEqual([
    { count: 2, locations: [], name: 'items' },
    { count: 1, locations: [], name: '1' },
  ])
})

test('getLargestArraysFromHeapSnapshotInternal - sorts by element count and leaves out empty arrays', () => {
  expect(getLargestArraysFromHeapSnapshotInternal(arraySnapshot)).toEqual([
    { count: 2, id: 5, name: 'items' },
    { count: 1, id: 3, name: 'items' },
  ])
})

test('getNamedClosureCountFromHeapSnapshotInternal - counts important context edges', () => {
  const snapshot = createSnapshot([
    ['closure', 'b'],
    ['closure', 'a'],
    ['closure', '', [['internal', 'context', 4]]],
    ['closure', 'named', [['internal', 'context', 5]]],
    [
      'object',
      'system / Context',
      [
        ['context', 'x', 6],
        ['context', 'y', 6],
        ['internal', 'scope_info', 6],
      ],
    ],
    ['object', 'system / Context', [['context', 'z', 6]]],
    ['object', 'Item'],
  ])
  expect(getNamedClosureCountFromHeapSnapshotInternal(snapshot)).toEqual([
    { contextNodeCount: 2, id: 5, name: 'x:y', type: 'closure' },
    { contextNodeCount: 1, id: 7, name: 'named', type: 'closure' },
    { contextNodeCount: 0, id: 3, name: 'a', type: 'closure' },
    { contextNodeCount: 0, id: 1, name: 'b', type: 'closure' },
  ])
})

test('getNamedConstructorCountFromHeapSnapshotInternal - uses the names of the scopes', () => {
  const snapshot = createSnapshot([
    ['synthetic', '', [['element', 1, 1]]],
    [
      'object',
      'Window',
      [
        ['property', 'editor', 2],
        ['property', 'onDidFocus', 5],
      ],
    ],
    [
      'object',
      'Editor',
      [
        ['property', 'this', 3],
        ['property', 'onDidChange', 3],
        ['property', 'onDidChange', 4],
      ],
    ],
    ['object', 'Emitter'],
    ['object', 'Emitter'],
    ['object', 'Emitter'],
  ])
  expect(getNamedConstructorCountFromHeapSnapshotInternal(snapshot, 'Emitter')).toEqual([
    { count: 2, name: 'Window.editor -> Editor.onDidChange' },
    { count: 1, name: 'Window.onDidFocus' },
  ])
  expect(getNamedConstructorCountFromHeapSnapshotInternal(snapshot, 'NotFound')).toEqual([])
})
