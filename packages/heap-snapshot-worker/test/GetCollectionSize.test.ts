import { expect, test } from '@jest/globals'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const fixturePath = fileURLToPath(new URL('fixtures/collection-size.mjs', import.meta.url))

test('counts the entries of maps and sets in real heap snapshots', async () => {
  const { stdout } = await execFileAsync(process.execPath, [fixturePath], { timeout: 50_000 })
  expect(JSON.parse(stdout)).toEqual({
    customMap: { map: 300, set: 0 },
    customSet: { map: 0, set: 300 },
    deletedEntries: { map: 0, set: 400 },
    empty: { map: 0, set: 0 },
    largeMap: { map: 1000, set: 0 },
    largeSet: { map: 0, set: 1000 },
    manySets: { map: 0, set: 1000 },
    numberKeys: { map: 1000, set: 0 },
    numberValues: { map: 1000, set: 0 },
    otherContext: { map: 0, set: 300 },
    weakCollections: { map: 0, set: 0 },
  })
}, 60_000)
