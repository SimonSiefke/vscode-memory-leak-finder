import { expect, test } from '@jest/globals'
import { createHeapSnapshotWriteStream } from '../src/parts/HeapSnapshotWriteStream/HeapSnapshotWriteStream.ts'

const snapshot = {
  snapshot: {
    meta: {
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [['context'], 'string_or_number', 'node'],
      location_fields: ['object_index', 'script_id', 'line', 'column'],
      node_fields: ['type', 'name'],
      node_types: [['object'], 'string'],
    },
    node_count: 3,
    edge_count: 2,
    trace_function_count: 0,
  },
  nodes: [0, 1, 0, 2, 0, 3],
  edges: [0, 1, 2, 0, 11, 4],
  trace_function_infos: [],
  trace_tree: [],
  samples: [],
  locations: [2, 5, 6, 7],
  strings: ['a]', '"nodes":[', 'c'],
}

const parse = (options: any, chunkSize: number) => {
  const data = new TextEncoder().encode(JSON.stringify(snapshot))
  const stream = createHeapSnapshotWriteStream({ parseStrings: true, ...options })
  for (let i = 0; i < data.length; i += chunkSize) {
    stream.handleChunk(data.slice(i, i + chunkSize))
  }
  stream.validateRequiredMetadata()
  const { edges, locations, nodes, strings } = stream.getResult()
  return { edges: [...edges], locations: [...locations], nodes: [...nodes], strings }
}

const { edges, locations, nodes, strings } = snapshot

test.each([1, 2, 3, 7, 64, 10_000])('skips edges and nodes - chunk size %i', (chunkSize) => {
  expect(parse({}, chunkSize)).toEqual({ edges, locations, nodes, strings })
  expect(parse({ parseEdges: false }, chunkSize)).toEqual({ edges: [], locations, nodes, strings })
  expect(parse({ parseEdges: false, parseNodes: false }, chunkSize)).toEqual({ edges: [], locations, nodes: [], strings })
})
