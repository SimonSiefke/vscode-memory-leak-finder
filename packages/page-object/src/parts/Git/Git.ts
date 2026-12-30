import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as Electron from '../Electron/Electron.ts'
import * as Exec from '../Exec/Exec.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as Root from '../Root/Root.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError, workspacePath }: CreateParams) => {
  const workspace = workspacePath ?? join(Root.root, '.vscode-test-workspace')

  return {
    async add() {
      try {
        await page.waitForIdle()
        await Exec.exec('git', ['add', '-f', '.'], { cwd: workspace, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to add`)
      }
    },
    async checkoutBranch(branchName: string) {
      try {
        await page.waitForIdle()
        await Exec.exec('git', ['checkout', branchName], { cwd: workspace, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to checkout branch ${branchName}`)
      }
    },
    async cloneRepository(repoUrl: string) {
      // Clear the workspace first
      const dirents = await readdir(workspace).catch(() => [])
      for (const dirent of dirents) {
        const absolutePath = join(workspace, dirent)
        await rm(absolutePath, { force: true, recursive: true })
      }
      // Clone directly into the workspace directory
      await Exec.exec('git', ['clone', repoUrl, '.'], { cwd: workspace, env: { ...process.env } })
      await page.waitForIdle()
    },
    async closeRepository(relativePath?: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitCloseRepository, {
          pressKeyOnce: true,
          stayVisible: Boolean(relativePath),
        })
        if (relativePath) {
          await quickPick.select(relativePath)
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close repository${relativePath ? ` at ${relativePath}` : ''}`)
      }
    },
    async commit(message: string) {
      try {
        await page.waitForIdle()
        await Exec.exec('git', ['commit', '-m', message], { cwd: workspace, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to commit`)
      }
    },
    async createBranch(branchName: string) {
      try {
        await page.waitForIdle()
        await Exec.exec('git', ['checkout', '-b', branchName], { cwd: workspace, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to create branch ${branchName}`)
      }
    },
    async getHeadCommit(): Promise<string> {
      try {
        const result = await Exec.exec('git', ['rev-parse', 'HEAD'], { cwd: workspace, env: { ...process.env } })
        return result.stdout.trim()
      } catch (error) {
        throw new VError(error, `Failed to get head commit`)
      }
    },
    async init() {
      try {
        await mkdir(workspace, { recursive: true })
        await Exec.exec('git', ['init', '-b', 'main'], { cwd: workspace, env: { ...process.env } })
        await Exec.exec('git', ['config', 'user.name', 'Test User'], { cwd: workspace, env: { ...process.env } })
        await Exec.exec('git', ['config', 'user.email', 'test@example.com'], { cwd: workspace, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to init`)
      }
    },
    async initRepository(relativePath: string) {
      try {
        const repositoryPath = join(workspace, relativePath)
        await mkdir(repositoryPath, { recursive: true })
        await Exec.exec('git', ['init', '-b', 'main'], { cwd: repositoryPath, env: { ...process.env } })
        await Exec.exec('git', ['config', 'user.name', 'Test User'], { cwd: repositoryPath, env: { ...process.env } })
        await Exec.exec('git', ['config', 'user.email', 'test@example.com'], { cwd: repositoryPath, env: { ...process.env } })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to init repository at ${relativePath}`)
      }
    },
    async openRepository(relativePath: string) {
      try {
        const repositoryPath = join(workspace, relativePath)
        const electron = Electron.create({ electronApp, expect, ideVersion, page, platform, VError })
        await electron.mockOpenDialog({
          bookmarks: [],
          canceled: false,
          filePaths: [repositoryPath],
        })
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitOpenRepository, { pressKeyOnce: true })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open repository at ${relativePath}`)
      }
    },
    async reopenClosedRepository(relativePath: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitReopenClosedRepositories, {
          pressKeyOnce: true,
          stayVisible: true,
        })
        await quickPick.select(` ${relativePath}`)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to reopen repository at ${relativePath}`)
      }
    },
    async shouldHaveCommitCount(count: number) {
      try {
        const result = await Exec.exec('git', ['rev-list', '--count', 'HEAD'], { cwd: workspace, env: { ...process.env } })
        const actual = Number.parseInt(result.stdout.trim(), 10)
        if (actual !== count) {
          throw new Error(`expected ${count} commits but got ${result.stdout.trim()}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check commit count ${count}`)
      }
    },
    async shouldHaveHeadCommit(commit: string) {
      try {
        const result = await Exec.exec('git', ['rev-parse', 'HEAD'], { cwd: workspace, env: { ...process.env } })
        const actual = result.stdout.trim()
        if (actual !== commit) {
          throw new Error(`expected HEAD to be ${commit} but got ${actual}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check head commit`)
      }
    },
    async shouldHaveLastCommitMessage(message: string) {
      try {
        const result = await Exec.exec('git', ['log', '-1', '--format=%s'], { cwd: workspace, env: { ...process.env } })
        const actual = result.stdout.trim()
        if (actual !== message) {
          throw new Error(`expected last commit message to be "${message}" but got "${actual}"`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check last commit message`)
      }
    },
    async shouldHaveNoStagedDiff(fileName: string) {
      try {
        const result = await Exec.exec('git', ['diff', '--cached', '--', fileName], { cwd: workspace, env: { ...process.env } })
        if (result.stdout !== '') {
          throw new Error(`expected no staged diff for ${fileName} but got ${result.stdout}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check staged diff for ${fileName}`)
      }
    },
    async shouldHaveStagedDiffContaining(fileName: string, text: string) {
      try {
        const result = await Exec.exec('git', ['diff', '--cached', '--', fileName], { cwd: workspace, env: { ...process.env } })
        if (!result.stdout.includes(text)) {
          throw new Error(`expected staged diff for ${fileName} to include ${text} but got ${result.stdout}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check staged diff contents for ${fileName}`)
      }
    },
    async shouldHaveWorkingTreeDiffContaining(fileName: string, text: string) {
      try {
        const result = await Exec.exec('git', ['diff', '--', fileName], { cwd: workspace, env: { ...process.env } })
        if (!result.stdout.includes(text)) {
          throw new Error(`expected working tree diff for ${fileName} to include ${text} but got ${result.stdout}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check working tree diff contents for ${fileName}`)
      }
    },
    async shouldNotHaveStagedDiffContaining(fileName: string, text: string) {
      try {
        const result = await Exec.exec('git', ['diff', '--cached', '--', fileName], { cwd: workspace, env: { ...process.env } })
        if (result.stdout.includes(text)) {
          throw new Error(`expected staged diff for ${fileName} not to include ${text} but got ${result.stdout}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check staged diff contents for ${fileName}`)
      }
    },
    async shouldNotHaveWorkingTreeDiffContaining(fileName: string, text: string) {
      try {
        const result = await Exec.exec('git', ['diff', '--', fileName], { cwd: workspace, env: { ...process.env } })
        if (result.stdout.includes(text)) {
          throw new Error(`expected working tree diff for ${fileName} not to include ${text} but got ${result.stdout}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to check working tree diff contents for ${fileName}`)
      }
    },
    async waitForRef(type: 'branch' | 'tag', name: string, exists: boolean) {
      try {
        const deadline = Date.now() + 10_000
        while (Date.now() < deadline) {
          const result = await Exec.exec('git', [type, '--list', name], { cwd: workspace, env: { ...process.env } })
          if ((result.stdout.trim() !== '') === exists) {
            return
          }
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        throw new Error(`expected ${type} ${name} to ${exists ? 'exist' : 'be deleted'}`)
      } catch (error) {
        throw new VError(error, `Failed to wait for ${type} ${name}`)
      }
    },
  }
}
