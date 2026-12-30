import { expect, test } from '@jest/globals'
import { getRetainerCutImpact } from '../src/parts/RetainerCutImpact/RetainerCutImpact.ts'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'

type Edge = readonly [property: string, target: number, kind?: 'weak' | 'context' | 'internal']
type Item = readonly [name: string, bytes: number, ...edges: Edge[]]

const snapshot = (items: Item[]): Snapshot => {
  const strings: string[] = []
  const text = (value: string) => strings.push(value) - 1
  const edges: number[] = []
  const nodes: number[] = []
  const edgeTypes = ['property', 'weak', 'context', 'internal']
  for (const [ordinal, [name, size, ...children]] of items.entries()) {
    nodes.push(ordinal === 0 ? 0 : 1, text(name), ordinal + 1, size, children.length)
    for (const [property, child, kind] of children) edges.push(edgeTypes.indexOf(kind || 'property'), text(property), child * 5)
  }
  return {
    edge_count: edges.length / 3,
    edges: Uint32Array.from(edges),
    extra_native_bytes: 0,
    locations: new Uint32Array(),
    meta: {
      edge_fields: ['type', 'name_or_index', 'to_node'],
      edge_types: [edgeTypes],
      location_fields: [],
      node_fields: ['type', 'name', 'id', 'self_size', 'edge_count'],
      node_types: [['synthetic', 'object']],
    },
    node_count: items.length,
    nodes: Uint32Array.from(nodes),
    strings,
  }
}

test('removing both independent references frees shared survivors exactly once, including a cycle', () => {
  const after = snapshot([
    ['root', 0, ['left', 1], ['right', 2], ['weak', 3, 'weak']],
    ['Service', 20, ['cache', 3]],
    ['Context', 20, ['listener', 3, 'context']],
    ['Row', 20, ['value', 4], ['previous', 5]],
    ['Data', 300, ['cycle', 3]],
    ['OldData', 500],
  ])
  const result = getRetainerCutImpact(new Set([1, 2, 3, 6]), after, 'Row')
  expect(result).toMatchObject({
    candidateCount: 1,
    cuts: [
      {
        target: 'Row',
        targetStillReachable: false,
        fields: [
          { owner: 'Service', property: 'cache', alone: { bytes: 0, objects: 0 } },
          { owner: 'Context', property: 'listener', alone: { bytes: 0, objects: 0 } },
        ],
        impact: { bytes: 320, objects: 2 },
        jointOnly: { bytes: 320, objects: 2 },
      },
    ],
    survivorBytes: 320,
    traversals: 3,
  })
})

test('pairs use separate paths even when the fields point to different intermediate containers', () => {
  const after = snapshot([
    ['root', 0, ['service', 1]],
    ['Service', 1, ['a', 2], ['b', 3]],
    ['Container', 10, ['table', 4, 'internal']],
    ['Container', 20, ['table', 4, 'internal']],
    ['Payload', 100],
  ])
  const result = getRetainerCutImpact(new Set([1, 2]), after, 'Payload')
  expect(result.cuts[0]).toMatchObject({
    fields: [{ alone: { bytes: 10 } }, { alone: { bytes: 20 } }],
    impact: { bytes: 130, objects: 3 },
    jointOnly: { bytes: 100, objects: 1 },
  })
})

test('a third path keeps the target alive and one independent field releases its own target', () => {
  const after = snapshot([
    ['root', 0, ['service', 1]],
    ['Service', 20, ['a', 2], ['b', 2], ['c', 2], ['only', 3]],
    ['Shared', 400],
    ['Single', 10],
  ])
  const result = getRetainerCutImpact(new Set([1, 2]), after)
  expect(result.cuts).toMatchObject([
    { target: 'Single', impact: { bytes: 10 }, targetStillReachable: false, jointOnly: { bytes: 0 } },
    { target: 'Shared', impact: { bytes: 0 }, targetStillReachable: true, jointOnly: { bytes: 0 } },
  ])
  expect(result.traversals).toBe(4)
})

test('caps the number of cuts and does not invent impact for a missing target', () => {
  const fields: Edge[] = Array.from({ length: 100 }, (_, i) => ['item' + i, i + 2])
  const children: Item[] = fields.map(() => ['Child', 16])
  const after = snapshot([['root', 0, ['parent', 1]], ['Parent', 20, ...fields], ...children])
  const before = new Set([1, 2])
  const result = getRetainerCutImpact(before, after)
  expect(result.candidateCount).toBe(100)
  expect(result.truncated).toBe(true)
  expect(result.cuts).toHaveLength(8)
  expect(result.traversals).toBeLessThanOrEqual(24)
  expect(getRetainerCutImpact(before, after, 'missing').cuts).toEqual([])
})

test('flags ambiguous paths involving weak collections', () => {
  const after = snapshot([
    ['root', 0, ['service', 1]],
    ['Service', 20, ['cache', 2]],
    ['WeakMap', 10, ['table', 3, 'internal']],
    ['Child', 16, ['data', 4]],
    ['Data', 8],
  ])
  const result = getRetainerCutImpact(new Set([1, 2, 3]), after, 'Child')
  expect(result.cuts[0].fields[0]).toMatchObject({ property: 'cache', weakCollectionOnPath: true })
  const data = getRetainerCutImpact(new Set([1, 2, 3]), after, 'Data')
  expect(data.cuts[0].fields[0]).toMatchObject({ property: 'data', weakCollectionOnPath: true })
})
