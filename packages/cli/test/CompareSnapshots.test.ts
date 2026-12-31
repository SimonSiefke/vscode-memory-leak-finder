import { afterAll, beforeAll, expect, jest, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { compareSnapshots, parseOptions } from '../src/parts/CompareSnapshots/CompareSnapshots.ts'
import { formatSnapshotComparison } from '../src/parts/FormatSnapshotComparison/FormatSnapshotComparison.ts'

let folder = ''
let before = ''
let after = ''

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'compare-snapshots-'))
  before = join(folder, 'before.heapsnapshot')
  after = join(folder, 'after.heapsnapshot')
  const code = `
class LeakedThing {}
const kept = [new LeakedThing()]
const { writeHeapSnapshot } = require('node:v8')
writeHeapSnapshot(${JSON.stringify(before)})
for (let i = 0; i < 7; i++) kept.push(new LeakedThing())
writeHeapSnapshot(${JSON.stringify(after)})
globalThis.kept = kept`
  await promisify(execFile)(process.execPath, ['-e', code])
}, 60_000)

afterAll(async () => {
  await rm(folder, { force: true, recursive: true })
})

const run = async (...argv: readonly string[]): Promise<string> => {
  const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true)
  try {
    await compareSnapshots(argv)
    return write.mock.calls.map(([text]) => text).join('')
  } finally {
    write.mockRestore()
  }
}

test('lists what grew between two snapshots', async () => {
  const output = join(folder, 'nested', 'result.json')
  // The class itself has the same location as its eight instances.
  expect(await run(before, after, '--min-growth=7', '--output', output)).toMatch(/\+7 +9 +LeakedThing +script \d+:\d+:\d+/)
  expect(JSON.parse(await readFile(output, 'utf8'))).toContainEqual(expect.objectContaining({ count: 9, delta: 7, name: 'LeakedThing' }))
}, 60_000)

test('ignores smaller growth', async () => {
  expect(await run(before, after, '--min-growth', '8')).not.toContain('LeakedThing')
}, 60_000)

test('uses the script map for locations', async () => {
  const [, id] = /LeakedThing +script (\d+)/.exec(await run(before, after)) || []
  const scriptMap = join(folder, 'scripts.json')
  await writeFile(scriptMap, JSON.stringify({ [id]: { url: 'https://example.com/app.js' } }))
  expect(await run(before, after, '--script-map', scriptMap)).toMatch(/LeakedThing +https:\/\/example\.com\/app\.js:\d+:\d+/)
}, 60_000)

test.each([
  [[], 'needs two files'],
  [['a.heapsnapshot'], 'needs two files'],
  [['a', 'b', 'c'], 'needs two files'],
  [['a', 'b', '--runs', '3'], 'Unknown option --runs'],
  [['a', 'b', '--min-growth', '0'], '--min-growth must be an integer'],
  [['a', 'b', '--output', './a'], 'must not overwrite'],
])('rejects %j', (argv, message) => {
  expect(() => parseOptions(argv)).toThrow(message)
})

test('fails for missing files', async () => {
  await expect(run(before, join(folder, 'missing.heapsnapshot'))).rejects.toThrow('File not found')
  await expect(run(before, after, '--script-map', join(folder, 'missing.json'))).rejects.toThrow('Cannot read the script map')
})

test('limits the printed rows', () => {
  const rows = Array.from({ length: 32 }, (_, index) => ({ count: 1, delta: 1, name: `f${index}` }))
  expect(formatSnapshotComparison(rows, 1)).toContain('... and 2 more.')
  expect(formatSnapshotComparison([], 5)).toBe('No function or class instance count grew by 5 or more.\n')
})
