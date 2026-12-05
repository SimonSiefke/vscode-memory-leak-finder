import assert from 'node:assert/strict'
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { TestContext } from '../../e2e/types.ts'

// Searching an agent host folder must finish when the folder contains a
// directory symlink cycle. The fixture extension runs the query the Copilot
// ignore service runs on workspace folders (`**/.git/HEAD`, no excludes, no
// result limit) against `vscode-agent-host` URIs, so it goes through the file
// service based search provider used for remote agent host workspaces.
//
// The control folder has no cycle and proves the search path works. The cycle
// folder adds two links back to its own root, so a walk that follows them
// branches without end. Both folders contain exactly one real `.git/HEAD`.

const searchBudget = 20_000

interface Search {
  duration: number
  error?: string
  paths?: string[]
  schemes?: string[]
  status: 'completed' | 'error' | 'timeout'
}

interface ProbeResult {
  control?: Search
  cycle?: Search
  error?: string
}

const readResult = async (path: string): Promise<ProbeResult | undefined> => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const waitForResult = async (path: string, timeout: number): Promise<ProbeResult> => {
  const deadline = Date.now() + timeout
  do {
    const result = await readResult(path)
    if (result) return result
    await new Promise((resolve) => setTimeout(resolve, 100))
  } while (Date.now() < deadline)
  throw new Error('Timed out waiting for the file search probe to report')
}

const createRepository = async (folder: string): Promise<void> => {
  await mkdir(join(folder, '.git'), { recursive: true })
  await mkdir(join(folder, 'src'), { recursive: true })
  await writeFile(join(folder, '.git/HEAD'), 'ref: refs/heads/main\n')
  await writeFile(join(folder, 'src/index.txt'), 'fixture\n')
}

const assertSearch = (name: string, search: Search | undefined, folder: string): void => {
  assert.ok(search, `The probe did not report the ${name} search`)
  assert.notEqual(search.status, 'timeout', `The ${name} search did not finish within ${searchBudget}ms`)
  assert.equal(search.status, 'completed', `The ${name} search failed: ${search.error}`)
  assert.deepEqual(search.schemes, ['vscode-agent-host'], `The ${name} search must run through the agent host file system`)
  assert.deepEqual(search.paths, [join(folder, '.git/HEAD')], `The ${name} search must report its repository exactly once`)
}

export const run = async ({ AgentsWindow, QuickPick }: TestContext): Promise<void> => {
  const fixtureParent = join(import.meta.dirname, '../../../.vscode-test-workspace')
  const root = join(fixtureParent, `agents-file-search-symlink-cycle-${Date.now()}`)
  const plain = join(root, 'plain')
  const cycle = join(root, 'cycle')
  try {
    await createRepository(plain)
    await createRepository(cycle)
    await symlink('..', join(cycle, 'src/self'), 'dir')
    await symlink('..', join(cycle, 'src/again'), 'dir')
    await writeFile(join(root, 'request.json'), JSON.stringify({ timeout: searchBudget }))
    await writeFile(join(fixtureParent, '.agents-file-search-fixture-root'), root)

    await AgentsWindow.shouldBeVisible()
    await QuickPick.waitForCommand('Agents File Search Probe: Run', 30_000)
    await QuickPick.executeCommand('Agents File Search Probe: Run')
    const result = await waitForResult(join(root, 'result.json'), 30_000 + 2 * searchBudget + 15_000)
    console.log('Agents file search symlink cycle:', JSON.stringify(result))

    assert.equal(result.error, undefined, result.error)
    assertSearch('control', result.control, plain)
    assertSearch('symlink cycle', result.cycle, cycle)
  } finally {
    await rm(join(fixtureParent, '.agents-file-search-fixture-root'), { force: true })
    await rm(root, { recursive: true, force: true })
  }
}
