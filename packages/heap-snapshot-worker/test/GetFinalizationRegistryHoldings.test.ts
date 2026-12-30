import { expect, test } from '@jest/globals'
import { getFinalizationRegistryHoldings } from '../src/parts/GetFinalizationRegistryHoldings/GetFinalizationRegistryHoldings.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

// Two cells with different V8 slot layouts share a payload and a weak target.
const fixture = (otherOwner: boolean, cellType = 'hidden'): Snapshot => {
  const edges: number[] = []
  const nodes: number[] = []
  const node = (type: number, name: number, size: number, links: [number, number, number][]) => {
    nodes.push(type, name, size, links.length)
    for (const [kind, slot, target] of links) edges.push(kind, slot, target * 4)
  }
  node(
    0,
    0,
    0,
    otherOwner
      ? [
          [0, 0, 1],
          [0, 0, 4],
        ]
      : [[0, 0, 1]],
  )
  node(1, 1, 16, [[1, 2, 2]])
  node(2, 2, 32, [
    [1, 0, 1],
    [1, 1, 4],
    [1, 3, 3],
    [2, 0, 6],
  ])
  node(2, 2, 32, [
    [1, 0, 1],
    [1, 2, 4],
    [1, 4, 2],
    [2, 0, 6],
  ])
  node(1, 3, 24, [
    [0, 0, 5],
    [2, 0, 6],
  ])
  node(1, 3, 1024, [[0, 0, 4]])
  node(1, 3, 4096, [])
  return {
    node_count: nodes.length / 4,
    edge_count: edges.length / 3,
    extra_native_bytes: 0,
    nodes: Uint32Array.from(nodes),
    edges: Uint32Array.from(edges),
    locations: new Uint32Array(),
    strings: ['root', 'FinalizationRegistry', 'system / WeakCell', 'Object'],
    meta: {
      node_fields: ['type', 'name', 'self_size', 'edge_count'],
      node_types: [['synthetic', 'object', cellType]],
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [['property', 'hidden', 'weak']],
      location_fields: [],
    },
  }
}

test('counts a cyclic shared payload once without including weak targets or cell links', () => {
  expect(getFinalizationRegistryHoldings(fixture(false))).toEqual({
    registries: 1,
    registrations: 2,
    distinctHoldings: 1,
    retainedBytes: 1048,
  })
})

test('excludes payload bytes independently reachable from a root', () => {
  expect(getFinalizationRegistryHoldings(fixture(true))).toEqual({
    registries: 1,
    registrations: 2,
    distinctHoldings: 1,
    retainedBytes: 0,
  })
})

test('recognizes the native weak cells in Chrome snapshots', () => {
  expect(getFinalizationRegistryHoldings(fixture(false, 'native')).retainedBytes).toBe(1048)
})
