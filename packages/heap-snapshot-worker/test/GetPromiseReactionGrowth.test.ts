import { expect, test } from '@jest/globals'
import { getPromiseReactionGrowth } from '../src/parts/GetPromiseReactionGrowth/GetPromiseReactionGrowth.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

test.each(['native', 'hidden'])(
  'walks a %s reaction list, ignoring lookalike properties, settled results and detached reactions',
  (kind) => {
    const snapshot: Snapshot = {
      node_count: 7,
      edge_count: 5,
      extra_native_bytes: 0,
      meta: {
        node_fields: ['type', 'name', 'edge_count'],
        node_types: [['object', kind, 'string']],
        edge_fields: ['type', 'name_or_index', 'to_node'],
        edge_types: [['property', 'internal', 'hidden']],
        location_fields: [],
      },
      strings: ['Promise', 'system / PromiseReaction', 'reactions_or_result', 'result'],
      nodes: Uint32Array.from([0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 2, 3, 0, 0, 0, 1, 1, 1, 0]),
      // The cycle in the synthetic list should terminate even with a malformed snapshot.
      edges: Uint32Array.from([1, 2, 3, 2, 1, 6, 2, 1, 3, 1, 2, 12, 0, 2, 18]),
      locations: new Uint32Array(),
    }
    expect(getPromiseReactionGrowth(snapshot)).toEqual({ reactions: 2, promises: 1, largestChain: 2 })
  },
)
