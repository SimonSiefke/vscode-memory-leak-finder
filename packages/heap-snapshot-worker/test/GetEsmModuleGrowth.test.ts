import { expect, test } from '@jest/globals'
import { getEsmModuleGrowth, groupUrl } from '../src/parts/GetEsmModuleGrowth/GetEsmModuleGrowth.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

test('omits query strings, credentials, fragments and inline source from report labels', () => {
  expect(groupUrl('https://user:pass@example.com/lib.mjs?rev=x#tag')).toBe('https://example.com/lib.mjs')
  expect(groupUrl('data:text/javascript,secret')).toBe('data:')
  expect(groupUrl(null)).toBe('(unresolved)')
})

test('ignores synthetic modules and unrelated objects named ModuleWrap', () => {
  const snapshot: Snapshot = {
    node_count: 7,
    edge_count: 5,
    extra_native_bytes: 0,
    meta: {
      node_fields: ['type', 'name', 'edge_count'],
      node_types: [['object', 'hidden', 'string']],
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [['property', 'internal']],
      location_fields: [],
    },
    strings: [
      'ModuleWrap',
      'system / SyntheticModule',
      'system / SourceTextModule',
      'url',
      'file:///a.mjs?version=1',
      'file:///a.mjs?version=2',
    ],
    nodes: Uint32Array.from([0, 0, 2, 0, 0, 2, 0, 0, 1, 1, 1, 0, 1, 2, 0, 2, 4, 0, 2, 5, 0]),
    edges: Uint32Array.from([0, 3, 15, 1, 0, 9, 0, 3, 18, 1, 0, 12, 0, 3, 15]),
    locations: new Uint32Array(),
  }
  expect(getEsmModuleGrowth(snapshot)).toEqual({ count: 1, groups: [{ url: 'file:///a.mjs', count: 1 }] })
})
