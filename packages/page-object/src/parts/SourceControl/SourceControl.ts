import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as Editor from '../Editor/Editor.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

const getMatchingText = async (styleElements: any, className: string): Promise<string> => {
  const [first, second] = className.split(' ')
  const styleCount = await styleElements.count()
  for (let i = 0; i < styleCount; i++) {
    const styleElement = styleElements.nth(i)
    const text = await styleElement.textContent({ allowHidden: true })
    if (text.includes(first) || text.includes(second)) {
      return text
    }
  }
  return ''
}

const getDecorationLine = (text: string, className: string): string => {
  const parts = className.split(' ')
  const lines = text.split('\n')
  for (const line of lines) {
    for (const part of parts) {
      if (line.startsWith(`.monaco-editor .${part}`)) {
        return line
      }
    }
  }
  return ''
}

const RE_CONTENT = /content: "(.*)"/

const getDecorationContent = (text: string, className: string): string => {
  const line = getDecorationLine(text, className)
  if (!line) {
    return ''
  }
  const curlyStartIndex = line.indexOf('{')
  const curlyEndIndex = line.lastIndexOf('}')
  if (curlyStartIndex === -1 || curlyEndIndex === -1) {
    return ''
  }
  const inner = line.slice(curlyStartIndex, curlyEndIndex)
  const contentMatch = inner.match(RE_CONTENT)
  if (!contentMatch) {
    return ''
  }
  const content = contentMatch[1]
  return content
}

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  const getRepository = (name: string) => {
    return page.locator('.sidebar .scm-provider :is(.label-name, .label > .name)', { hasExactText: name }).first()
  }

  const commitInputSelector = ':is(.native-edit-context, .inputarea)'

  const focusCommitInput = async () => {
    const input = page.locator('.sidebar .scm-input')
    await expect(input).toBeVisible()
    await page.waitForIdle()
    const editContext = input.locator(commitInputSelector).first()
    await editContext.focus()
    await expect(input).toBeFocused({ descendantSelector: commitInputSelector })
    return input
  }

  const getCommitInputLines = () => {
    return page.locator('.sidebar .scm-input .view-lines')
  }

  // Monaco renders spaces in view lines as non-breaking spaces.
  const getCommitInputText = (message: string): string | RegExp => {
    if (!message) {
      return ''
    }
    const escaped = message.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll(' ', String.raw`[ \u00a0]`)
    return new RegExp(`^${escaped}$`)
  }

  return {
    async checkoutBranch(branchName: string) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitCheckoutTo, {
          stayVisible: true,
        })
        await page.waitForIdle()
        await quickPick.select(` ${branchName}`)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to checkout branch "${branchName}"`)
      }
    },
    async clearCommitMessage() {
      try {
        await focusCommitInput()
        await page.keyboard.press(platform === 'darwin' ? 'Meta+A' : 'Control+A')
        await page.keyboard.press('Backspace')
        await page.waitForIdle()
        await expect(getCommitInputLines()).toHaveText('')
      } catch (error) {
        throw new VError(error, `Failed to clear commit message`)
      }
    },
    async closeRepository(name: string) {
      try {
        const repository = getRepository(name)
        await expect(repository).toBeVisible()
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.open(repository)
        await contextMenu.shouldHaveItem('Close Repository')
        await contextMenu.select('Close Repository')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close repository "${name}"`)
      }
    },
    async commitFromInput() {
      try {
        await focusCommitInput()
        await page.keyboard.press(platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter')
        await page.waitForIdle()
        // The git extension clears the input box only after the commit succeeded.
        await expect(getCommitInputLines()).toHaveText('', { timeout: 15_000 })
      } catch (error) {
        throw new VError(error, `Failed to commit from input box`)
      }
    },
    async disableInlineBlame() {
      try {
        const decoration = page.locator('[class^="ced-1-TextEditorDecorationType"]').nth(1)
        await expect(decoration).toBeVisible()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ToggleBlameEditorDecoration)
        await page.waitForIdle()
        await expect(decoration).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to disable inline`)
      }
    },
    async doMoreAction(name: string) {
      await page.waitForIdle()
      const moreActions = page.locator('.sidebar [aria-label^="Views and More Actions"]')
      await expect(moreActions).toBeVisible()
      await page.waitForIdle()
      const contextMenu = ContextMenu.create({
        electronApp,
        expect,
        ideVersion,
        page,
        platform,
        VError,
      })
      const menu = page.locator('.context-view.monaco-menu-container .actions-container')
      const item = menu.locator('.action-item', { hasText: name })
      // Toggle items such as "View as Tree" / "View as List" update shortly
      // after the previous toggle, so a menu opened right away can still show
      // the old label. Reopen the menu until the requested item is offered.
      for (let i = 0; ; i++) {
        await moreActions.click()
        await page.waitForIdle()
        await expect(menu).toBeVisible()
        try {
          await expect(item).toBeVisible({ timeout: 1000 })
          break
        } catch (error) {
          if (i === 9) {
            throw error
          }
        }
        await page.keyboard.press('Escape')
        await expect(menu).toBeHidden()
        await page.waitForIdle()
      }
      await contextMenu.shouldHaveItem(name)
      await page.waitForIdle()
      await contextMenu.select(name)
      await page.waitForIdle()
    },
    async enableInlineBlame({ expectedDecoration }: { expectedDecoration: RegExp }) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ToggleBlameEditorDecoration)
        await page.waitForIdle()
        const editor = Editor.create({ electronApp, expect, ideVersion, page, platform, VError })
        await editor.focus()
        await editor.cursorRight()
        await page.waitForIdle()
        const decoration = page.locator('[class^="ced-1-TextEditorDecorationType"]').nth(1)
        await expect(decoration).toBeVisible()
        await page.waitForIdle()
        const className = await decoration.getAttribute('class')
        const styleElements = page.locator('style')
        const text = await getMatchingText(styleElements, className)
        if (!text) {
          throw new Error(`decoration css not found`)
        }
        const content = getDecorationContent(text, className)
        if (!expectedDecoration.test(content)) {
          throw new Error(`expected decoration content to be ${expectedDecoration}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to enable inline blame`)
      }
    },
    async hideBranchPicker() {
      try {
        await page.waitForIdle()
        const quickInput = page.locator('.quick-input-widget.show-checkboxes')
        await expect(quickInput).toBeVisible()
        await page.keyboard.press('Escape')
        await page.waitForIdle()
        await expect(quickInput).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide branch picker`)
      }
    },
    async hideGraph() {
      try {
        await page.waitForIdle()
        const input = page.locator('.scm-input')
        await expect(input).toBeVisible()
        await page.waitForIdle()
        const editContext = input.locator('.native-edit-context')
        await expect(editContext).toBeVisible()
        await page.waitForIdle()
        const management = page.locator('[aria-label="Source Control Management"]')
        await expect(management).toBeVisible()
        await page.waitForIdle()
        const graph = page.locator('[aria-label="Graph Section"]')
        const count = await graph.count()
        if (count === 0) {
          return
        }
        const actions = page.locator(`[aria-label="Source Control actions"]`)
        await expect(actions).toBeVisible()
        await page.waitForIdle()
        const moreActions = actions.locator(`[aria-label^="Views and More Actions"]`)
        await expect(moreActions).toBeVisible()
        await page.waitForIdle()
        await moreActions.click()
        await page.waitForIdle()
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.shouldHaveItem(`Graph`)
        // Selecting the item hides the graph and closes the menu.
        await contextMenu.select('Graph')
        await page.waitForIdle()
        await expect(graph).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide graph`)
      }
    },
    async openChange(name: string) {
      try {
        const file = page.locator(`[role="treeitem"][aria-label^="${name}"]`)
        await expect(file).toBeVisible()
        const diffEditor = page.locator('.monaco-diff-editor')
        const open = async (fn: () => Promise<void>) => {
          await fn()
          try {
            await expect(diffEditor).toBeVisible({
              timeout: 5000,
            })
            return true
          } catch {
            return false
          }
        }
        if (await open(() => file.click())) {
          return
        }
        if (await open(() => file.dblclick())) {
          return
        }
        await file.click()
        if (await open(() => page.keyboard.press('Enter'))) {
          return
        }
        throw new Error(`diff editor did not open`)
      } catch (error) {
        throw new VError(error, `Failed to open change "${name}"`)
      }
    },
    async refresh() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitRefresh)
      } catch (error) {
        throw new VError(error, `Failed to git refresh`)
      }
    },
    async selectBranch(branchName: string) {
      try {
        await page.waitForIdle()
        const quickInput = page.locator('.quick-input-widget.show-checkboxes')
        await expect(quickInput).toBeVisible()
        const option = quickInput.locator('.label-name', {
          hasExactText: branchName,
        })
        await expect(option).toBeVisible()
        await option.click()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select branch "${branchName}"`)
      }
    },
    async shouldHaveCommitMessage(message: string) {
      try {
        await expect(getCommitInputLines()).toHaveText(getCommitInputText(message))
      } catch (error) {
        throw new VError(error, `Failed to verify commit message "${message}"`)
      }
    },
    async shouldHaveHistoryItem(name: string, { timeout }: { timeout?: number } = {}) {
      try {
        const history = page.locator('[aria-label="Source Control History"]')
        await expect(history).toBeVisible({ timeout })
        const item = history.locator(`.monaco-list-row[aria-label^="${name}"]`)
        await expect(item).toBeVisible({ timeout })
      } catch (error) {
        throw new VError(error, `Failed to verify history item`)
      }
    },
    async shouldHaveRepositoryCount(count: number) {
      const expectedCount = Number(count)
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const activityBarItem = activityBar.locator(`.action-item:has(.action-label[aria-label^="Source Control"])`)
        await expect(activityBarItem).toBeVisible()
        const expanded = await activityBarItem.getAttribute('aria-expanded')
        if (expanded === 'false') {
          await activityBarItem.click()
        }
        const sideBar = page.locator('.sidebar')
        const title = sideBar.locator('.composite.title')
        await expect(title).toHaveText('Source Control')
        const repositoryRows = page.locator('.sidebar .scm-repositories-view .monaco-list-row')
        const repositoryProviders = page.locator('.sidebar .scm-provider')
        const repositoryInputs = page.locator('.sidebar .scm-input')
        const sourceControlManagement = page.locator('.sidebar [aria-label="Source Control Management"]')
        const sourceControlActions = page.locator('.sidebar [aria-label="Source Control actions"]')
        const getRepositoryCount = async () => {
          const repositoryRowCount = await repositoryRows.count()
          if (repositoryRowCount > 0) {
            return repositoryRowCount
          }
          const repositoryProviderCount = await repositoryProviders.count()
          if (repositoryProviderCount > 0) {
            return repositoryProviderCount
          }
          const repositoryInputCount = await repositoryInputs.count()
          if (repositoryInputCount > 0) {
            return repositoryInputCount
          }
          if (count === 1) {
            const sourceControlManagementCount = await sourceControlManagement.count()
            if (sourceControlManagementCount > 0) {
              return 1
            }
            const sourceControlActionsCount = await sourceControlActions.count()
            if (sourceControlActionsCount > 0) {
              return 1
            }
          }
          return 0
        }
        const timeout = 10_000
        const startTime = Date.now()
        while (Date.now() - startTime < timeout) {
          const actualCount = await getRepositoryCount()
          if (Number(actualCount) === expectedCount) {
            return
          }
          await (() => {
            const { promise, resolve } = Promise.withResolvers<void>()
            setTimeout(resolve, 100)
            return promise
          })()
        }
        const actualCount = await getRepositoryCount()
        throw new Error(`expected repository count ${expectedCount} but got ${actualCount}`)
      } catch (error) {
        throw new VError(error, `Failed to verify repository count ${expectedCount}`)
      }
    },
    async shouldHaveRepository(name: string) {
      try {
        const repository = getRepository(name)
        await expect(repository).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify repository "${name}"`)
      }
    },
    async shouldHaveUnstagedFile(name: string) {
      try {
        const changesPart = page.locator('[role="treeitem"][aria-label="Changes"]')
        await expect(changesPart).toBeVisible({ timeout: 15_000 })
        const file = page.locator(`[role="treeitem"][aria-label^="${name}"]`)
        await expect(file).toBeVisible({ timeout: 15_000 })
      } catch (error) {
        throw new VError(error, `Failed to check unstaged file`)
      }
    },
    async shouldNotHaveUnstagedFile(name: string) {
      try {
        const file = page.locator(`[role="treeitem"][aria-label^="${name}"]`)
        await expect(file).toBeHidden({ timeout: 15_000 })
      } catch (error) {
        throw new VError(error, `Failed to check that ${name} is not an unstaged file`)
      }
    },
    async shouldNotHaveChange(name: string) {
      try {
        const file = page.locator(`.sidebar [role="treeitem"][aria-label^="${name},"]`)
        await expect(file).toBeHidden({ timeout: 15_000 })
      } catch (error) {
        throw new VError(error, `Failed to verify that change "${name}" is hidden`)
      }
    },
    async shouldNotHaveHistoryItem(name: string, { timeout }: { timeout?: number } = {}) {
      try {
        const history = page.locator('[aria-label="Source Control History"]')
        await expect(history).toBeVisible()
        const item = history.locator(`.monaco-list-row[aria-label^="${name}"]`)
        await expect(item).toBeHidden({ timeout })
      } catch (error) {
        throw new VError(error, `Failed to verify that history item is hidden`)
      }
    },
    async shouldNotHaveRepository(name: string) {
      try {
        const repository = getRepository(name)
        await expect(repository).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that repository "${name}" is hidden`)
      }
    },
    async show() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const activityBarItem = activityBar.locator(`.action-item:has(.action-label[aria-label^="Source Control"])`)
        await expect(activityBarItem).toBeVisible()
        const expanded = await activityBarItem.getAttribute('aria-expanded')
        if (expanded === 'false') {
          await activityBarItem.click()
        }
        const sideBar = page.locator('.sidebar')
        const title = sideBar.locator('.composite.title')
        await expect(title).toHaveText('Source Control')
      } catch (error) {
        throw new VError(error, `Failed to show source control`)
      }
    },
    async showBranchPicker() {
      try {
        await page.waitForIdle()
        const graphSection = page.locator('[aria-label="Graph Section"]')
        await expect(graphSection).toBeVisible()
        const action = graphSection.locator('a.scm-graph-history-item-picker')
        await expect(action).toHaveAttribute('aria-disabled', null)
        await expect(action).toBeVisible()
        await page.waitForIdle()
        await action.click()
        await page.waitForIdle()
        const quickInput = page.locator('.quick-input-widget.show-checkboxes')
        await expect(quickInput).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to show branch picker`)
      }
    },
    async showGraph() {
      try {
        await page.waitForIdle()
        const input = page.locator('.scm-input')
        await expect(input).toBeVisible()
        await page.waitForIdle()
        const editContext = input.locator('.native-edit-context')
        await expect(editContext).toBeVisible()
        await page.waitForIdle()
        const management = page.locator('[aria-label="Source Control Management"]')
        await expect(management).toBeVisible()
        await page.waitForIdle()
        const graph = page.locator('[aria-label="Graph Section"]')
        const count = await graph.count()
        if (count > 0) {
          return
        }
        const actions = page.locator(`[aria-label="Source Control actions"]`)
        await expect(actions).toBeVisible()
        await page.waitForIdle()
        const moreActions = actions.locator(`[aria-label^="Views and More Actions"]`)
        await expect(moreActions).toBeVisible()
        await page.waitForIdle()
        await moreActions.click()
        await page.waitForIdle()
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.openSubMenu('Views')
        await contextMenu.checkSubItem('Graph')
        await page.waitForIdle()
        // await contextMenu.close()
        await page.waitForIdle()
        await expect(graph).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show graph`)
      }
    },
    async stageFile(name: string, parentFolder?: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitStageAllChanges)
        const file = page.locator(`[role="treeitem"][aria-label^="${name}"]`)
        if (parentFolder) {
          await expect(file).toHaveAttribute('aria-label', `${name}, Index Added, ${[parentFolder]}`)
        } else {
          await expect(file).toHaveAttribute('aria-label', `${name}, Index Added`)
        }
      } catch (error) {
        throw new VError(error, `Failed to stage file`)
      }
    },
    async typeCommitMessage(message: string) {
      try {
        await focusCommitInput()
        await page.keyboard.typeCharacters(message)
        await page.waitForIdle()
        await expect(getCommitInputLines()).toHaveText(getCommitInputText(message))
      } catch (error) {
        throw new VError(error, `Failed to type commit message "${message}"`)
      }
    },
    async undoLastCommit() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.UndoLastCommit)
      } catch (error) {
        throw new VError(error, `Failed to undo last commit`)
      }
    },
    async unstageAllChanges() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitUnstageAllChanges)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to unstage all changes`)
      }
    },
    async unstageFile(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GitUnstageAllChanges)
        const file = page.locator(`[role="treeitem"][aria-label^="${name}"]`)
        await expect(file).toHaveAttribute('aria-label', `${name}, Untracked`)
      } catch (error) {
        throw new VError(error, `Failed to unstage file`)
      }
    },
    async viewAsList() {
      try {
        await this.doMoreAction('View as List')
        const src = page.locator('[aria-label="src"][aria-expanded="true"]')
        await expect(src).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to view as list`)
      }
    },
    async viewAsTree() {
      try {
        await this.doMoreAction('View as Tree')
        const src = page.locator('[aria-label="src"][aria-expanded="true"]')
        await expect(src).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to view as tree`)
      }
    },
    async stash(message: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Git: Stash', { stayVisible: 'dont-care' })
        await quickPick.submitInput(message)
      } catch (error) {
        throw new VError(error, `Failed to stash`)
      }
    },
    async popLatestStash() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Git: Pop Latest Stash')
      } catch (error) {
        throw new VError(error, `Failed to pop latest stash`)
      }
    },
    async createTag(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Git: Create Tag...', { stayVisible: 'dont-care' })
        await quickPick.submitInput(name)
        await quickPick.submitInput('message')
      } catch (error) {
        throw new VError(error, `Failed to create tag ${name}`)
      }
    },
    async deleteTag(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Git: Delete Tag...', { stayVisible: 'dont-care' })
        await quickPick.select(` ${name}`)
      } catch (error) {
        throw new VError(error, `Failed to delete tag ${name}`)
      }
    },
    async createBranch(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Git: Create Branch...', { stayVisible: 'dont-care' })
        await quickPick.submitInput(name)
      } catch (error) {
        throw new VError(error, `Failed to create branch ${name}`)
      }
    },
    async deleteBranch(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Git: Delete Branch...', { stayVisible: 'dont-care' })
        await quickPick.select(` ${name}`)
      } catch (error) {
        throw new VError(error, `Failed to delete branch ${name}`)
      }
    },
  }
}
