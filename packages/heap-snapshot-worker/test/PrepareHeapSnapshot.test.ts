import { afterAll, beforeAll, expect, test } from '@jest/globals'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareHeapSnapshot } from '../src/parts/PrepareHeapSnapshot/PrepareHeapSnapshot.ts'

let dir = ''
let path = ''

const meta = {
  edge_fields: ['type', 'name_or_index', 'to_node'],
  location_fields: ['object_index', 'script_id', 'line', 'column'],
  node_fields: ['type', 'name', 'id'],
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'prepare-heap-snapshot-'))
  path = join(dir, 'snapshot.json')
  await writeFile(
    path,
    JSON.stringify({
      snapshot: { meta, edge_count: 1, node_count: 2, trace_function_count: 0 },
      nodes: [1, 2, 3, 4, 5, 4_294_967_295],
      edges: [7, 8, 9],
      locations: [0, 1, 2, 3],
      strings: ['', 'a"b', 'c\\d', 'e\nf', ',', 'é'],
    }),
  )
})

afterAll(async () => {
  await rm(dir, { force: true, recursive: true })
})

test.each([true, false])('prepareHeapSnapshot - parseStrings: %s', async (parseStrings) => {
  const empty = new Uint32Array(0)
  expect(await prepareHeapSnapshot(path, { parseStrings })).toEqual({
    edge_count: 1,
    edges: new Uint32Array([7, 8, 9]),
    locations: new Uint32Array([0, 1, 2, 3]),
    meta,
    metaData: meta,
    node_count: 2,
    nodes: new Uint32Array([1, 2, 3, 4, 5, 4_294_967_295]),
    strings: parseStrings ? ['', 'a"b', String.raw`c\d`, String.raw`e\nf`, ',', 'é'] : [],
    traceFunctionInfos: empty,
    traceTree: empty,
    traceTreeParents: empty,
  })
})

test('prepareHeapSnapshot - missing file', async () => {
  await expect(prepareHeapSnapshot(join(dir, 'missing.json'), { parseStrings: true })).rejects.toThrow('ENOENT')
})
