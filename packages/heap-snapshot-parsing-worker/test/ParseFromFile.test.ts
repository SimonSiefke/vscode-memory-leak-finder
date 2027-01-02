import { afterAll, beforeAll, expect, test } from '@jest/globals'
import { createReadStream } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseFromFile } from '../src/parts/ParseFromFile/ParseFromFile.ts'
import { parseFromFileFast } from '../src/parts/ParseFromFileFast/ParseFromFileFast.ts'
import { parseFromStream } from '../src/parts/ParseFromStream/ParseFromStream.ts'

let dir = ''

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'parse-from-file-'))
})

afterAll(async () => {
  await rm(dir, { force: true, recursive: true })
})

const createSnapshot = (nodeCount: number, edgeCount: number, strings: readonly string[]) => {
  const numbers = (length: number, max: number): readonly number[] => Array.from({ length }, (_, i) => (i * 7919) % max)
  return {
    snapshot: {
      meta: {
        edge_fields: ['type', 'name_or_index', 'to_node'],
        location_fields: ['object_index', 'script_id', 'line', 'column'],
        node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'detachedness'],
      },
      edge_count: edgeCount,
      node_count: nodeCount,
      trace_function_count: 0,
    },
    nodes: numbers(nodeCount * 6, 4_294_967_295),
    edges: numbers(edgeCount * 3, 100_003),
    trace_function_infos: [],
    trace_tree: [],
    samples: [],
    locations: numbers(40, 1000),
    strings,
  }
}

const writeSnapshot = async (name: string, content: string): Promise<string> => {
  const path = join(dir, name)
  await writeFile(path, content)
  return path
}

const parse = async (path: string, parseStrings = false): Promise<any> => {
  const strings: string[] = []
  const result = await parseFromFile(path, {
    onStringsChunk(chunk) {
      strings.push(...JSON.parse(Buffer.from(chunk).toString()))
    },
    parseStrings,
  })
  expect(result.strings).toEqual([])
  return { ...result, strings }
}

test.each([true, false])('parseFromFile - small file, parseStrings: %s', async (parseStrings) => {
  const path = await writeSnapshot('small.json', JSON.stringify(createSnapshot(3, 5, ['', 'a"b', 'c\\d', 'e\nf', ',', 'é'])))
  expect(await parse(path, parseStrings)).toEqual(await parseFromStream(createReadStream(path), { parseStrings }))
})

test('parseFromFile - returns the strings without onStringsChunk', async () => {
  const path = await writeSnapshot('no-callback.json', JSON.stringify(createSnapshot(3, 5, ['', 'a"b', 'é'])))
  expect(await parseFromFile(path, { parseStrings: true })).toEqual(await parseFromStream(createReadStream(path), { parseStrings: true }))
})

test('parseFromFile - large file with multiple threads and chunks', async () => {
  const strings = Array.from({ length: 20_000 }, (_, i) => (i % 3 === 0 ? ',' : `"string"\n${i}\\`.repeat(50)))
  const path = await writeSnapshot('large.json', JSON.stringify(createSnapshot(50_000, 500_000, strings)))
  const actual = await parse(path, true)
  const expected = await parseFromStream(createReadStream(path), { parseStrings: true })
  // Comparing large arrays with toEqual is slow
  for (const key of ['nodes', 'edges', 'locations'] as const) {
    expect(Buffer.compare(Buffer.from(actual[key].buffer), Buffer.from(expected[key].buffer))).toBe(0)
  }
  expect(actual.strings.length).toBe(strings.length)
  expect(actual.strings.every((string: string, i: number) => string === expected.strings[i])).toBe(true)
}, 30_000)

test('parseFromFile - uses the streaming parser for allocation traces', async () => {
  const snapshot = createSnapshot(1, 1, ['a'])
  const path = await writeSnapshot(
    'trace.json',
    JSON.stringify({
      ...snapshot,
      snapshot: {
        ...snapshot.snapshot,
        meta: { ...snapshot.snapshot.meta, trace_function_info_fields: ['function_id', 'name'], trace_node_fields: ['id', 'children'] },
        trace_function_count: 1,
      },
      trace_function_infos: [1, 2],
      trace_tree: [1, []],
    }),
  )
  const onStringsChunk = (): void => {
    throw new Error('unexpected strings')
  }
  expect(await parseFromFileFast(path, { onStringsChunk, parseStrings: true })).toBeUndefined()
  const result = await parse(path, true)
  expect([...result.traceFunctionInfos]).toEqual([1, 2])
  expect(result.strings).toEqual(['a'])
})

test('parseFromFile - wrong number of nodes', async () => {
  const snapshot = createSnapshot(2, 1, ['a'])
  const path = await writeSnapshot('wrong-count.json', JSON.stringify({ ...snapshot, nodes: snapshot.nodes.slice(1) }))
  await expect(parse(path)).rejects.toThrow('Incorrect number of elements in heapsnapshot, expected 12, but got 11')
})

test('parseFromFile - truncated file', async () => {
  const text = JSON.stringify(createSnapshot(2, 1, ['a', 'b']))
  const path = await writeSnapshot('truncated.json', text.slice(0, text.indexOf('"edges"')))
  await expect(parse(path)).rejects.toThrow('Heap snapshot parsing did not complete successfully')
})

test('parseFromFile - missing file', async () => {
  await expect(parse(join(dir, 'missing.json'))).rejects.toThrow('ENOENT')
})
