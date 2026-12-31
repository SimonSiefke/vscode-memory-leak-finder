import { execFile } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { TestContext } from '../../e2e/types.ts'

const git = promisify(execFile)
const title = `Agents changes test ${Date.now()}`
const repositoryRoot = join(import.meta.dirname, '../../..')

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  const root = join(repositoryRoot, '.vscode-test-workspace', 'agents-changes')
  await rm(root, { recursive: true, force: true })
  await mkdir(join(root, 'ready'), { recursive: true })
  for (const name of ['a.txt', 'b.txt', 'ready/c.txt']) await writeFile(join(root, name), 'before\n')
  await git('git', ['init', '--initial-branch=main', root])
  await git('git', ['-C', root, 'add', '.'])
  await git('git', [
    '-C',
    root,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    `core.hooksPath=${root}/.git/no-hooks`,
    'commit',
    '--no-gpg-sign',
    '-m',
    'init',
  ])
  for (const name of ['a.txt', 'b.txt']) await writeFile(join(root, name), 'after\n')
  await AgentsWindow.newChat()
  await AgentsWindow.selectWorkspace(root, 'ready')
  await AgentsWindow.sendNewChat(title)
  await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.')
  await AgentsWindow.setSidePanelVisible(true)
  // opens the diff of a single file instead of all files
  for (const relativePath of ['settings.json', 'profiles/builtin/agents/settings.json']) {
    const settingsPath = join(repositoryRoot, '.vscode-user-data-dir', 'User', relativePath)
    const settings = JSON.parse(await readFile(settingsPath, 'utf8'))
    await writeFile(settingsPath, JSON.stringify({ ...settings, 'sessions.changes.openSingleFileDiff': true }, null, 2))
  }
  await new Promise((resolve) => setTimeout(resolve, 2000))
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.openChangedFile('a.txt')
  await AgentsWindow.openChangedFile('b.txt')
}
