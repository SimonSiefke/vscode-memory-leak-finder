import { expect, test } from '@jest/globals'
import { resolveCollectionOwners } from '../src/parts/GetCollectionOwners/GetCollectionOwners.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

test('ignores a weak shortcut and returns the owning service, field and retained bytes', () => {
  const snapshot: Snapshot = {
    edge_count: 5,
    edges: Uint32Array.from([1, 0, 10, 0, 1, 5, 1, 0, 20, 0, 2, 10, 0, 3, 15]),
    extra_native_bytes: 0,
    locations: new Uint32Array(),
    meta: {
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [['property', 'weak']],
      location_fields: [],
      node_fields: ['type', 'name', 'id', 'self_size', 'edge_count'],
      node_types: [['synthetic', 'object']],
    },
    node_count: 5,
    nodes: Uint32Array.from([0, 0, 1, 0, 3, 1, 4, 3, 20, 1, 1, 5, 5, 40, 1, 1, 6, 7, 100, 0, 1, 5, 9, 40, 0]),
    strings: ['', 'service', '_models', 'table', 'ModelService', 'Map', 'Array'],
  }
  expect(resolveCollectionOwners(snapshot, ['5', '9', '1000'])).toEqual({
    5: { path: ['(root).service', 'ModelService._models'], retainedBytes: 140 },
  })
})
