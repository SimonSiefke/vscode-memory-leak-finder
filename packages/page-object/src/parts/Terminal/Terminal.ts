import { moveMouse } from '../MoveMouse/MoveMouse.ts'
import * as Panel from '../Panel/Panel.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'
import * as Workspace from '../Workspace/Workspace.ts'

const escapeRegExp = (value: string): string => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const cleanup = async ({ page, row1 }: { page: any; row1: any }) => {
  for (let i = 0; i < 50; i++) {
    await page.waitForIdle()
    await page.keyboard.press('Backspace')
    await page.waitForIdle()
    const text = await row1.textContent()
    if (text.endsWith('$ ')) {
      return
    }
  }
}

const waitForTerminalReady = async ({ page, row1 }: { page: any; row1: any }): Promise<boolean> => {
  for (let i = 0; i < 50; i++) {
    await page.waitForIdle()
    await page.keyboard.press('a')
    await page.waitForIdle()
    const text = await row1.textContent()
    if (text.includes('aaaaa')) {
      await cleanup({ page, row1 })
      return true
    }
  }
  return false
}

import type { CreateParams } from '../CreateParams/CreateParams.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError, workspacePath }: CreateParams) => {
  return {
    // Read the rendered rows: the accessibility tree only exists with accessibility
    // support on, which the default test settings turn off.
    async waitForShellPrompt() {
      await expect(page.locator('.terminal .xterm-screen')).toBeVisible()
      await expect(page.locator('.terminal .xterm-rows')).toHaveText(/\$\s/)
    },
    async shouldHaveOutputLine(text: string) {
      const line = page.locator('.terminal .xterm-rows > div', { hasExactText: text })
      await expect(line).toHaveCount(1)
    },
    async add() {
      try {
        await page.waitForIdle()
        const newTerminal = page.locator('[aria-label^="New Terminal"]')
        await newTerminal.click()
        const terminalTabs = page.locator('[aria-label="Terminal tabs"]')
        await expect(terminalTabs).toBeVisible()
        const tabsEntry = page.locator('.tabs-list .terminal-tabs-entry')
        await expect(tabsEntry).toHaveCount(2)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to add terminal`)
      }
    },
    async clear() {
      try {
        await page.waitForIdle()
        await this.execute('clear')
        // TODO maybe verify terminal is clear
      } catch (error) {
        throw new VError(error, `Failed to clear terminal`)
      }
    },
    async clearFindInput() {
      try {
        await page.waitForIdle()
        const find = page.locator('.simple-find-part.visible')
        await expect(find).toBeVisible()
        await page.waitForIdle()
        const findInput = find.locator('.input[aria-label="Find"]')
        await expect(findInput).toBeVisible()
        await findInput.clear()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to clear terminal find input`)
      }
    },
    async closeFind() {
      try {
        await page.waitForIdle()
        const find = page.locator('.simple-find-part.visible')
        await expect(find).toBeVisible()
        await page.keyboard.press('Escape')
        await page.waitForIdle()
        await expect(find).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close terminal find`)
      }
    },
    async execute(command: string, { waitForFile = '', viaNativeKeyboard = false } = {}) {
      try {
        await page.waitForIdle()
        if (viaNativeKeyboard) await page.keyboard.typeCharacters(command)
        else await this.type(command)
        await page.keyboard.press('Enter')
        await page.waitForIdle()
        if (waitForFile) {
          const workspace = Workspace.create({
            electronApp,
            expect,
            ideVersion,
            page,
            platform,
            VError,
            ...(workspacePath ? { workspacePath } : {}),
          })
          const exists = await workspace.waitForFile(waitForFile)
          if (!exists) {
            throw new Error(`expected file to be created`)
          }
        }
      } catch (error) {
        throw new VError(error, `Failed to execute terminal command`)
      }
    },
    async focusHover() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.TerminalFocusHover)
        await page.waitForIdle()
        const hover = page.locator('.monaco-hover.workbench-hover')
        await expect(hover).toBeVisible()
        await expect(hover).toBeFocused()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to focus hover`)
      }
    },
    async ignoreHover() {
      try {
        await page.waitForIdle()
        const hover = page.locator('.monaco-hover.workbench-hover')
        await expect(hover).toBeVisible()
        await expect(hover).toBeFocused()
        await page.waitForIdle()
        await page.keyboard.press('Escape')
        await page.waitForIdle()
        await expect(hover).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to dismiss hover`)
      }
    },
    async killAll() {
      try {
        await page.waitForIdle()
        const panel = Panel.create({ electronApp, expect, ideVersion, page, platform, VError })
        await panel.hide()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.KillAllTerminals)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to kill all terminals`)
      }
    },
    async killFirst() {
      try {
        await page.waitForIdle()
        const killTerminal = page.locator('[aria-label="Kill Terminal"]')
        await killTerminal.click()
        const terminal = page.locator('.terminal')
        await expect(terminal).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to kill terminal`)
      }
    },
    async killSecond() {
      try {
        await page.waitForIdle()
        const terminalTabs = page.locator('[aria-label="Terminal tabs"]')
        await expect(terminalTabs).toBeVisible()
        const tabsEntry = page.locator('.tabs-list .terminal-tabs-entry')
        await expect(tabsEntry).toHaveCount(2)
        await page.waitForIdle()
        const secondEntry = tabsEntry.nth(1)
        const deleteAction = secondEntry.locator('[aria-label^="Kill"]')
        await deleteAction.click()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await page.waitForIdle()
        if (ideVersion && ideVersion.minor <= 106) {
          // do nothing
        } else {
          await quickPick.executeCommand(WellKnownCommands.FocusTerminal)
        }
        const count = await terminalTabs.count()
        if (count > 1) {
          throw new Error(`expected terminal tab count to be zero or one`)
        }
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        await expect(terminal).toHaveCount(1)
        await page.waitForIdle()
        if (ideVersion && ideVersion.minor <= 106) {
          // do nothing
        } else {
          await expect(terminal).toHaveClass('focus')
        }
      } catch (error) {
        throw new VError(error, `Failed to kill second terminal`)
      }
    },
    async moveToEditorArea() {
      try {
        await page.waitForIdle()
        // const body = page.locator('body')
        // await body.focus()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.MoveTerminalToEditorArea, {
          pressKeyOnce: true,
        })
        await page.waitForIdle()
        // TODO verify terminal tab is visible
      } catch (error) {
        throw new VError(error, `Failed to move panel to editor area`)
      }
    },
    async moveToPanelArea() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.MoveTerminalToPanelArea)
        await page.waitForIdle()
        // TODO verify terminal tab is hidden
      } catch (error) {
        throw new VError(error, `Failed to move panel to panel area`)
      }
    },
    async openFind() {
      try {
        await page.waitForIdle()
        await page.keyboard.press('Control+f')
        await page.waitForIdle()
        const find = page.locator('.simple-find-part.visible')
        await expect(find).toBeVisible()
        await page.waitForIdle()
        const inputBox = find.locator('.monaco-inputbox')
        await expect(inputBox).toHaveClass('idle')
        await expect(inputBox).toHaveClass('synthetic-focus')
        await page.waitForIdle()
        const input = find.locator('input[placeholder="Find"]')
        await expect(input).toBeVisible()
        await page.waitForIdle()
        await expect(input).toBeFocused()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open terminal find`)
      }
    },
    async restartPtyHost() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RestartPtyHost)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to restart pty host`)
      }
    },
    async scrollToBottom() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.TerminalScrollToBottom)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll to bottom`)
      }
    },
    async scrollToTop() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.TerminalScrollToTop)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll to top`)
      }
    },
    async setFindInput(value: string) {
      try {
        await page.waitForIdle()
        const find = page.locator('.simple-find-part.visible')
        await expect(find).toBeVisible()
        await page.waitForIdle()
        const findInput = find.locator('.input[aria-label="Find"]')
        await expect(findInput).toBeVisible()
        await findInput.type(value)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set terminal find input`)
      }
    },
    async shouldContainText(text: string | RegExp, timeout = 30_000) {
      try {
        await page.waitForIdle()
        const terminal = page.locator('.terminal.xterm')
        await expect(terminal).toBeVisible()
        const rows = terminal.locator('.xterm-rows')
        await expect(rows).toBeVisible()
        const pattern = typeof text === 'string' ? new RegExp(escapeRegExp(text)) : text
        await expect(rows).toHaveText(pattern, { timeout })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify terminal contains text ${text}`)
      }
    },
    async shouldHaveIncompleteDecoration(enabled: boolean) {
      const terminal = page.locator('.terminal.xterm')
      await page.waitForIdle()

      const decoration = terminal.locator('.codicon-terminal-decoration-incomplete')
      if (enabled) {
        await expect(decoration).toBeVisible()
      } else {
        await expect(decoration).toBeHidden()
      }
      await page.waitForIdle()
    },
    async shouldHaveQuickFix(enabled: boolean) {
      try {
        await page.waitForIdle()
        const quickFix = page.locator('.terminal.xterm .xterm-decoration.quick-fix')
        if (enabled) {
          await expect(quickFix).toBeVisible()
        } else {
          await expect(quickFix).toBeHidden()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify terminal quick fix`)
      }
    },
    async shouldHaveSuccessDecoration() {
      try {
        await page.waitForIdle()
        const terminal = page.locator('.terminal.xterm')
        await expect(terminal).toBeVisible()
        const decoration = terminal.locator('.codicon-terminal-decoration-success.terminal-command-decoration')
        await expect(decoration).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify terminal success decoration`)
      }
    },
    async show({ waitForReady = false } = {}) {
      try {
        await page.waitForIdle()
        await page.focus()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.FocusTerminal, { pressKeyOnce: true })
        const terminalSplitPane = page.locator('.terminal-split-pane')
        await expect(terminalSplitPane).toBeVisible()
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        await expect(terminal).toHaveCount(1)
        await expect(terminal).toBeVisible()
        await terminal.locator('.xterm-screen').click()
        await expect(terminal).toHaveClass('focus')
        await page.waitForIdle()
        if (waitForReady) {
          await this.waitForReady()
        }
      } catch (error) {
        throw new VError(error, `Failed to show terminal`)
      }
    },
    async split() {
      try {
        await page.waitForIdle()
        const splitTerminalButton = page.locator('.action-label[aria-label^="Split Terminal"]')
        await expect(splitTerminalButton).toBeVisible()
        await splitTerminalButton.click()
        const terminal = page.locator('.terminal')
        await expect(terminal).toHaveCount(2)
        const secondTerminal = terminal.nth(1)
        await expect(secondTerminal).toBeVisible()
        await expect(secondTerminal).toHaveClass('focus')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to split terminal`)
      }
    },
    async startDictation() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.StartDictationInTerminal)
        await expect(page.locator('.terminal .terminal-voice')).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to start dictation in terminal`)
      }
    },
    async stopDictation() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.StopDictationInTerminal)
        await expect(page.locator('.terminal .terminal-voice')).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to stop dictation in terminal`)
      }
    },
    async type(command: string) {
      try {
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        const textarea = terminal.locator('.xterm-helper-textarea')
        await expect(textarea).toBeFocused()
        const rows = terminal.locator('.xterm-rows')
        await expect(rows).toBeVisible()
        const cursor = terminal.locator('.xterm-cursor')
        await expect(cursor).toBeVisible()
        await page.waitForIdle()
        const letters = command.split('')
        for (const letter of letters) {
          await page.waitForIdle()
          await page.keyboard.press(letter)
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to type`)
      }
    },
    async waitForReady() {
      await page.waitForIdle()
      const terminal = page.locator('.terminal')
      const textarea = terminal.locator('.xterm-helper-textarea')
      await expect(textarea).toBeFocused()
      const rows = terminal.locator('.xterm-rows')
      await expect(rows).toBeVisible()
      const cursor = terminal.locator('.xterm-cursor')
      await expect(cursor).toBeVisible()
      const row1 = rows.nth(0)
      await expect(row1).toHaveText(/\$/)
      await page.waitForIdle()
      const isReady = await waitForTerminalReady({ page, row1 })
      if (!isReady) {
        throw new Error(`terminal is not ready`)
      }
      await page.waitForIdle()
    },
    async rename(name: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Terminal: Rename...', { stayVisible: 'dont-care' })
        await quickPick.submitInput(name)
        await expect(page.locator('.part.panel .single-terminal-tab')).toHaveText(new RegExp(name))
      } catch (error) {
        throw new VError(error, `Failed to rename terminal`)
      }
    },
    async unsplit() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Terminal: Unsplit Terminal')
        await expect(page.locator('.part.panel .terminal-group .terminal')).toHaveCount(2)
        await expect(page.locator('.tabs-list .terminal-tabs-entry')).toHaveCount(2)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to unsplit terminal`)
      }
    },
    async createInEditorArea() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'Terminal: Create New Terminal in Editor Area',
        )
        await expect(page.locator('.part.editor .terminal-editor .xterm-screen')).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to create terminal in editor area`)
      }
    },
    async createWithProfile(profileName: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        // each profile has an icon in front of its name, which leaves a space at the start of the text
        const label = ` ${profileName}`
        await quickPick.showPicker('Create New Terminal (With Profile)', label)
        await quickPick.select(label)
        // VS Code does not open the panel for profiles that are contributed
        await this.show()
        // the process that runs the shell can be busy in the first seconds
        await expect(page.locator('.terminal .xterm-rows')).toHaveText(/\$\s/, { timeout: 30_000 })
      } catch (error) {
        throw new VError(error, `Failed to create terminal with profile ${profileName}`)
      }
    },
    async exitShell() {
      try {
        await this.execute('exit')
        await expect(page.locator('.terminal')).toHaveCount(0, { timeout: 30_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to exit shell`)
      }
    },
    async shouldHaveEditorTerminalCount(count: number) {
      try {
        await expect(page.locator('.part.editor .terminal-editor .xterm')).toHaveCount(count)
      } catch (error) {
        throw new VError(error, `Expected ${count} terminal editors`)
      }
    },
    async showWithShellIntegration() {
      // changed terminal profiles are only loaded every two seconds, until then a terminal still uses the previous profile
      const maxTries = 6
      for (let i = 1; i <= maxTries; i++) {
        await this.show()
        await this.waitForShellPrompt()
        try {
          await this.shouldHaveIncompleteDecoration(true)
          return
        } catch (error) {
          if (i === maxTries) {
            throw new VError(error, `Failed to show terminal with shell integration`)
          }
        }
        await this.killAll()
      }
    },
    async shouldHaveInitialHint() {
      try {
        const hint = page.locator('.terminal .xterm-decoration.terminal-initial-hint')
        await expect(hint).toHaveCount(1, { timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify terminal initial hint`)
      }
    },
    async hoverSecondLinkWhileFirstHoverIsLocked({ firstLink, secondLink }: { firstLink: string; secondLink: string }) {
      const dispatchAlt = async (type: string) => {
        await page.evaluate({
          expression: `(() => {
  const target = document.activeElement || document.body
  target.dispatchEvent(new KeyboardEvent('${type}', { altKey: ${type === 'keydown'}, bubbles: true, code: 'AltLeft', key: 'Alt', keyCode: 18 }))
})()`,
        })
      }
      try {
        const getLink = (text: string) => page.locator('.terminal .xterm-rows > div > span', { hasExactText: text })
        const first = getLink(firstLink)
        const second = getLink(secondLink)
        await expect(first).toBeVisible()
        await expect(second).toBeVisible()
        await moveMouse(page, first)
        const hover = page.locator('.monaco-hover')
        await expect(hover).toBeVisible()
        // the hover puts a target element over the link, which is now below the mouse
        await moveMouse(page, first)
        // the alt key keeps the hover open while the mouse moves away
        await dispatchAlt('keydown')
        await expect(page.locator('.workbench-hover-container.locked')).toBeVisible()
        await moveMouse(page, second)
        // the hover of the second link is requested after a delay, but not shown
        await new Promise((resolve) => setTimeout(resolve, 1500))
        await expect(hover).toHaveCount(1)
        await moveMouse(page, page.locator('.part.editor'))
        await dispatchAlt('keyup')
        await expect(hover).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hover terminal link ${secondLink} while another hover is locked`)
      }
    },
    async shouldUseGpuAcceleration(enabled: boolean) {
      try {
        const layer = page.locator('.terminal.xterm .xterm-link-layer')
        await expect(layer).toHaveCount(enabled ? 1 : 0, { timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify terminal gpu acceleration ${enabled}`)
      }
    },
  }
}
