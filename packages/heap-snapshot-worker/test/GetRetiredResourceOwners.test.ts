import { expect, test } from '@jest/globals'
import { resolveRetiredResourceOwners } from '../src/parts/GetRetiredResourceOwners/GetRetiredResourceOwners.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

const snapshot: Snapshot = {
  edge_count: 8,
  edges: Uint32Array.from([0, 1, 5, 0, 2, 10, 0, 3, 15, 1, 4, 20, 0, 5, 25, 0, 6, 30, 0, 7, 35, 0, 5, 25]),
  extra_native_bytes: 0,
  locations: new Uint32Array(),
  meta: {
    edge_fields: ['type', 'name_or_index', 'to_node'],
    edge_types: [['property', 'weak']],
    location_fields: [],
    node_fields: ['type', 'name', 'id', 'self_size', 'edge_count'],
    node_types: [['synthetic', 'object', 'string']],
  },
  node_count: 8,
  nodes: Uint32Array.from([
    0, 0, 1, 0, 4, 1, 8, 3, 20, 1, 1, 9, 5, 20, 1, 1, 10, 7, 20, 1, 1, 11, 9, 20, 1, 2, 12, 11, 30, 0, 2, 13, 13, 30, 0, 1, 14, 15, 30, 0,
  ]),
  strings: [
    '',
    'diagnostics',
    'history',
    'schemasById',
    'weak',
    'uri',
    'resource',
    'file:///tmp/test%20file.schema.json',
    'DiagnosticEntry',
    'DocumentHistory',
    'Object',
    'FileWatcher',
    'C:\\work\\item.json',
    'item.json',
    'SchemaHandle',
  ],
}

test('recognizes Windows paths and encoded schema keys while excluding history and weak edges', () => {
  const report = resolveRetiredResourceOwners(snapshot, [
    { id: 'item.json', run: 1 },
    { id: 'test file.schema.json', run: 2 },
  ])
  expect(report).toMatchObject({
    ownerCount: 1,
    owners: [{ owner: 'DiagnosticEntry', resource: 'item.json', retiredAtRun: 1, field: 'uri' }],
    cacheCount: 1,
    caches: [{ resource: 'test file.schema.json', retiredAtRun: 2, field: '[key]' }],
  })
})

test('ignores a partial filename and a document that has not been retired', () => {
  expect(resolveRetiredResourceOwners(snapshot, [{ id: 'tem.json', run: 1 }])).toEqual({
    ownerCount: 0,
    owners: [],
    cacheCount: 0,
    caches: [],
  })
})
