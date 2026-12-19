import { expect, test } from '@jest/globals'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'
import { getClosureCountFromHeapSnapshotInternal } from '../src/parts/GetClosureCountFromHeapSnapshotInternal/GetClosureCountFromHeapSnapshotInternal.ts'

const meta = {
  edge_fields: ['type', 'name_or_index', 'to_node'],
  edge_types: [['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak']],
  location_fields: ['object_index', 'script_id', 'line', 'column'],
  node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id', 'detachedness'],
  node_types: [['hidden', 'array', 'string', 'object', 'code', 'closure', 'regexp', 'number', 'native']],
}

const strings = ['', 'innerA', 'context', 'system / Context', 'system / NativeContext', 'builtin', 'map', 'prototype', 'captured']

test('counts functions whose context is a function, block or module context', () => {
  // prettier-ignore
  const snapshot: Snapshot = {
    edge_count: 6,
    edges: new Uint32Array([
      // node 0: closure with a captured context and a property edge named "context"
      2, 2, 35, // property "context" -> builtin closure, must be ignored
      3, 2, 21, // internal "context" -> system / Context
      // node 1: closure bound to the native context only
      3, 6, 35, // internal "map"
      3, 2, 28, // internal "context" -> system / NativeContext
      // node 2: second closure sharing the captured context
      3, 2, 21, // internal "context" -> system / Context
      // node 3: context, with a variable edge
      0, 8, 35,
    ]),
    extra_native_bytes: 0,
    locations: new Uint32Array([]),
    meta,
    node_count: 6,
    nodes: new Uint32Array([
      5, 1, 1, 32, 2, 0, 0, // closure innerA
      5, 5, 3, 32, 2, 0, 0, // closure builtin
      5, 1, 5, 32, 1, 0, 0, // closure innerA
      3, 3, 7, 24, 1, 0, 0, // system / Context
      0, 4, 9, 24, 0, 0, 0, // system / NativeContext
      5, 5, 11, 32, 0, 0, 0, // closure without edges
    ]),
    strings,
  }
  expect(getClosureCountFromHeapSnapshotInternal(snapshot)).toBe(2)
})

test('counts Chromium contexts, which carry a scope suffix in their name', () => {
  // prettier-ignore
  const snapshot: Snapshot = {
    edge_count: 2,
    edges: new Uint32Array([
      3, 2, 14, // internal "context" -> system / Context / scope @12
      3, 2, 21, // internal "context" -> system / NativeContext / vscode-file://vscode-app
    ]),
    extra_native_bytes: 0,
    locations: new Uint32Array([]),
    meta,
    node_count: 4,
    nodes: new Uint32Array([
      5, 1, 1, 32, 1, 0, 0, // closure
      5, 1, 3, 32, 1, 0, 0, // closure
      3, 3, 5, 24, 0, 0, 0, // system / Context / scope @12
      8, 4, 7, 24, 0, 0, 0, // system / NativeContext / vscode-file://vscode-app
    ]),
    strings: ['', 'fn', 'context', 'system / Context / scope @12', 'system / NativeContext / vscode-file://vscode-app'],
  }
  expect(getClosureCountFromHeapSnapshotInternal(snapshot)).toBe(1)
})

test('returns 0 when the snapshot has no contexts', () => {
  // prettier-ignore
  const snapshot: Snapshot = {
    edge_count: 0,
    edges: new Uint32Array([]),
    extra_native_bytes: 0,
    locations: new Uint32Array([]),
    meta,
    node_count: 1,
    nodes: new Uint32Array([
      3, 1, 1, 32, 0, 0, 0,
    ]),
    strings: ['', 'object'],
  }
  expect(getClosureCountFromHeapSnapshotInternal(snapshot)).toBe(0)
})
