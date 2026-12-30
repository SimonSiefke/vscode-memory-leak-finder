import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as Panel from '../Panel/Panel.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async clearFilter() {
      try {
        await page.waitForIdle()
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeVisible()
        const findMatch = page.locator('.findMatchInline').first()
        await expect(findMatch).toBeVisible()
        const outputActions = page.locator('[aria-label="Output actions"]')
        await expect(outputActions).toBeVisible()
        const input = outputActions.locator('input[placeholder^="Filter"]')
        await expect(input).toBeVisible()
        await input.focus()
        await page.waitForIdle()
        await input.clear()
        await page.waitForIdle()
        await expect(input).toHaveValue('')
        await page.waitForIdle()
        // await expect(findMatch).toBeHidden({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed clear filter output`)
      }
    },
    async shouldHaveText(text: RegExp, timeout = 30_000): Promise<void> {
      const output = page.locator('.pane-body.output-view .view-lines')
      await expect(output).toBeVisible()
      await expect(output).toHaveText(text, { timeout })
    },
    async filter(filterValue: string, options: { timeout?: number } = {}) {
      try {
        await page.waitForIdle()
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeVisible()
        await page.waitForIdle()
        const outputActions = page.locator('[aria-label="Output actions"]')
        await expect(outputActions).toBeVisible()
        await page.waitForIdle()
        const input = outputActions.locator('input[placeholder^="Filter"]')
        await expect(input).toBeVisible()
        await page.waitForIdle()
        await input.focus()
        await page.waitForIdle()
        await expect(input).toBeFocused()
        await page.waitForIdle()
        await input.clear()
        await page.waitForIdle()
        await input.setValue(filterValue)
        await page.waitForIdle()
        const findMatch = page
          .locator('.findMatchInline', {
            hasText: filterValue,
          })
          .first()
        await expect(findMatch).toBeVisible(options)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to filter output`)
      }
    },
    async hide() {
      try {
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeVisible()
        const panel = Panel.create({ electronApp, expect, ideVersion, page, platform, VError })
        await panel.hide()
        await expect(outputView).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide output`)
      }
    },
    async moveOutputToSidebar() {
      try {
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeVisible()
        // "Move To" is in the context menu of the panel's Output tab, not in "Views and More Actions...".
        const outputTab = page.locator('.panel .composite-bar .action-item:has(.action-label[aria-label^="Output"])')
        await expect(outputTab).toBeVisible()
        const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
        await contextMenu.open(outputTab)
        await contextMenu.openSubMenu('Move To', false)
        const primarySideBar = page.locator('.monaco-submenu .action-menu-item:has(.action-label[aria-label="Primary Side Bar"])')
        await expect(primarySideBar).toBeVisible()
        await expect(primarySideBar).toBeFocused()
        await page.keyboard.press('Enter')
        await page.waitForIdle()
        const sideBarOutputView = page.locator('.part.sidebar .pane-body.output-view')
        await expect(sideBarOutputView).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to move output to sidebar`)
      }
    },
    async openEditor() {
      try {
        await page.waitForIdle()
        const moreActions = page.locator('.panel [aria-label="Views and More Actions..."]')
        await expect(moreActions).toBeVisible()
        await page.waitForIdle()
        await moreActions.focus()
        await page.waitForIdle()
        await expect(moreActions).toBeFocused()
        await page.waitForIdle()
        await moreActions.click()
        await page.waitForIdle()
        const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
        await contextMenu.shouldHaveItem('Open Output in Editor')
        await contextMenu.select('Open Output in Editor')
        await page.waitForIdle()
        const editor = page.locator('.part.editor .editor-instance[data-mode-id="log"]')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open output in editor`)
      }
    },
    async select(channelName: string, options: { shouldHaveContent?: boolean } = {}) {
      try {
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeVisible()
        const select = page.locator('.panel [aria-label="Output actions"] .monaco-select-box')
        await expect(select).toBeVisible()
        await page.waitForIdle()
        const current = await select.getValue()
        if (current === channelName) {
          return
        }
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.SelectOutputChannel, {
          pressKeyOnce: true,
          stayVisible: true,
        })
        await quickPick.select(channelName)
        await expect(select).toHaveValue(channelName)

        const editor = outputView.locator('.monaco-editor[data-uri^="output:"]')
        await expect(editor).toBeVisible()
        await page.waitForIdle()

        if (options.shouldHaveContent) {
          const lines = editor.locator('.view-line')
          const count = await lines.count()
          if (count === 0) {
            throw new Error(`channel has no content`)
          }
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select output channel ${channelName}`)
      }
    },
    async show() {
      try {
        await page.waitForIdle()
        const outputView = page.locator('.pane-body.output-view')
        await expect(outputView).toBeHidden()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.OutputFocusOnOutputView, {
          pressKeyOnce: true,
        })
        await page.waitForIdle()
        await expect(outputView).toBeVisible()
        await page.waitForIdle()
        const paneBody = page.locator('.pane-body.output-view')
        await expect(paneBody).toBeVisible()
        await page.waitForIdle()
        if (ideVersion && ideVersion.minor <= 100) {
          const inputArea = paneBody.locator('.inputarea')
          await expect(inputArea).toBeVisible()
          await page.waitForIdle()
          await expect(inputArea).toBeFocused()
        } else {
          const inputArea = paneBody.locator('.native-edit-context')
          await expect(inputArea).toBeVisible()
          await page.waitForIdle()
          await expect(inputArea).toBeFocused()
        }
        await page.waitForIdle()
        const viewLines = outputView.locator('.view-lines')
        await expect(viewLines).toBeVisible()
        await page.waitForIdle()
        const select = page.locator('.panel [aria-label="Output actions"] .monaco-select-box')
        await expect(select).toBeVisible()
        await page.waitForIdle()
        const cursor = outputView.locator('.cursor.monaco-mouse-cursor-text')
        await expect(cursor).toBeVisible()
        await page.waitForIdle()
        await expect(cursor).toHaveCount(1)
        await page.waitForIdle()
        const clearAction = page.locator('.panel [aria-label="Clear Output"]')
        await expect(clearAction).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show output`)
      }
    },
  }
}
