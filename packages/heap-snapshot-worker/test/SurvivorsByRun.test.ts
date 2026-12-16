import { expect, test } from '@jest/globals'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SourceMapGenerator } from 'source-map'
import type { Snapshot } from '../src/parts/Snapshot/Snapshot.ts'
import { getSurvivorsByRun, updateFirstSeen } from '../src/parts/SurvivorsByRun/SurvivorsByRun.ts'

interface Entry {
  readonly id: number
  readonly line?: number
  readonly weak?: boolean
}

const snapshot = (entries: Entry[]): Snapshot => ({
  edge_count: entries.length + 1,
  edges: Uint32Array.from([0, 1, 5, ...entries.flatMap(({ weak }, i) => [weak ? 2 : 1, i, 5 * (i + 2)])]),
  extra_native_bytes: 0,
  locations: Uint32Array.from(entries.flatMap(({ line = 8 }, i) => [5 * (i + 2), 42, 0, line, 9])),
  meta: {
    edge_fields: ['type', 'name_or_index', 'to_node'],
    edge_types: [['property', 'element', 'weak']],
    location_fields: ['object_index', 'script_id', 'script_object_index', 'line', 'column'],
    node_fields: ['type', 'name', 'id', 'self_size', 'edge_count'],
    node_types: [['synthetic', 'object', 'closure']],
  },
  node_count: entries.length + 2,
  nodes: Uint32Array.from([0, 0, 1, 0, 1, 1, 2, 3, 10, entries.length, ...entries.flatMap(({ id }) => [2, 3, id, 100, 0])]),
  strings: ['', 'listeners', 'Array', 'onChange'],
})

test('intersects live IDs across reordered checkpoints and reports the oldest surviving path', async () => {
  const baseline = updateFirstSeen(snapshot([{ id: 5 }]), new Map(), 0)
  const one = updateFirstSeen(snapshot([{ id: 7 }, { id: 9 }, { id: 5 }]), baseline, 1)
  const five = updateFirstSeen(snapshot([{ id: 5 }, { id: 11 }, { id: 7 }]), one, 2)
  expect(five.has(9)).toBe(false)
  const final = snapshot([{ id: 13 }, { id: 11 }, { id: 5 }, { id: 7 }, { id: 15, weak: true }])
  const result = await getSurvivorsByRun(final, five, [0, 1, 5, 6], { 42: { url: 'fixture.js' } })
  expect(result).toMatchObject({
    checkpoints: [0, 1, 5, 6],
    locationCount: 1,
    rows: [
      {
        count: 3,
        intervals: 3,
        name: 'onChange',
        path: [{ property: 'listeners' }, { property: '[3]', sourceName: 'Array' }],
        representativeId: 7,
        sourceLocation: 'fixture.js:9:10',
        survivorCounts: [1, 1, 1],
      },
    ],
    survivors: 3,
  })
})

test('ranks repeated retention above a larger one-time cache and excludes cleared entries', async () => {
  const previous = new Map([
    [5, 1],
    [7, 1],
    [9, 1],
    [11, 1],
    [13, 1],
  ])
  const final = snapshot([{ id: 5 }, { id: 7 }, { id: 9 }, { id: 11, line: 12 }, { id: 15, line: 12 }])
  const result = await getSurvivorsByRun(final, previous, [0, 1, 5], {})
  expect(result.rows.map((row) => row.survivorCounts)).toEqual([
    [1, 1],
    [3, 0],
  ])
  expect(result.rows[0].sourceLocation).toBe('script 42:13:10')
  const empty = await getSurvivorsByRun(snapshot([]), previous, [0, 1, 5], {})
  expect(empty.rows).toEqual([])
})

test('rejects unsupported location metadata instead of treating it as a clean heap', () => {
  const input = snapshot([])
  expect(() => updateFirstSeen({ ...input, meta: { ...input.meta, location_fields: [] } }, new Map(), 0)).toThrow('source locations')
})

test('resolves original source locations with a relative source map', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'survivors-map-'))
  try {
    const sourceMap = new SourceMapGenerator({ file: 'bundle.js' })
    sourceMap.addMapping({
      generated: { column: 9, line: 9 },
      original: { column: 3, line: 7 },
      name: 'onChange',
      source: '../../src/vs/editor.ts',
    })
    await writeFile(join(directory, 'bundle.js.map'), sourceMap.toString())
    const url = pathToFileURL(join(directory, 'bundle.js')).toString()
    const result = await getSurvivorsByRun(snapshot([{ id: 5 }]), new Map(), [0, 1], { 42: { url, sourceMapUrl: 'bundle.js.map' } })
    expect(result.rows[0]).toMatchObject({
      originalLocation: 'src/vs/editor.ts:7:3',
      originalName: 'onChange',
      sourceLocation: url + ':9:10',
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
