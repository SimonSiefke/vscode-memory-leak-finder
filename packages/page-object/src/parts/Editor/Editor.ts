import { basename } from 'node:path'
import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as Character from '../Character/Character.ts'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as Electron from '../Electron/Electron.ts'
import * as IsMacos from '../IsMacos/IsMacos.ts'
import * as KeyBindings from '../KeyBindings/KeyBindings.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WebView from '../WebView/WebView.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

const initialDiagnosticTimeout = 60_000

const isNotebook = (file: string) => {
  return file.endsWith('.ipynb')
}

const isImage = (file: string) => {
  return file.endsWith('.svg')
}

const isVideo = (file: string) => {
  return file.endsWith('.mp4') || file.endsWith('.webm') || file.endsWith('.avi')
}

const isBinary = (file: string) => {
  return file.endsWith('.bin') || file.endsWith('.exe') || file.endsWith('.dll') || file.endsWith('.so')
}

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  // The first Escape can go to another widget or arrive before the editor has focus again.
  const pressEscapeUntilHidden = async (widget: any): Promise<void> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await page.keyboard.press('Escape')
      try {
        await expect(widget).toBeHidden({ timeout: 1000 })
        return
      } catch {
        await page.waitForIdle()
      }
    }
    await expect(widget).toBeHidden()
  }

  return {
    async warmUpTextEditor(fileName = 'webview-benchmark-warmup.txt') {
      const modifier = IsMacos.isMacos(platform) ? 'Meta' : 'Control'
      const quickPick = page.locator('.quick-input-widget')
      const input = quickPick.locator('.ibwrapper .input')
      const option = quickPick.locator('.label-name', { hasExactText: fileName })
      const tab = page.locator(`[role="tab"][data-resource-name="${fileName}"]`)
      await page.keyboard.press(`${modifier}+p`)
      await expect(input).toBeVisible({ timeout: 10_000 })
      await input.typeAndWaitFor(fileName, option, { timeout: 10_000 })
      await option.click()
      await expect(tab).toBeVisible()
      await page.keyboard.press(`${modifier}+w`)
      await expect(tab).toBeHidden()
    },
    async acceptInlineCompletion() {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        const inlineCompletion = editor.locator('.ghost-text, .inline-suggestion-text, [class*="ghost-text"], [class*="inline-suggestion"]')
        await expect(inlineCompletion).toBeVisible()
        await page.waitForIdle()
        await page.keyboard.press('Tab')
        await page.waitForIdle()
        await expect(inlineCompletion).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to accept inline completion`)
      }
    },
    async acceptRename() {
      try {
        await page.waitForIdle()
        const renameInput = page.locator('.rename-input')
        await expect(renameInput).toBeVisible()
        await page.waitForIdle()
        await expect(renameInput).toBeFocused()
        await page.waitForIdle()
        await page.keyboard.press('Enter')
        await page.waitForIdle()
        await expect(renameInput).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to accept rename`)
      }
    },
    async addCursorBelow() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.AddCursorBelow)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to add cursor below`)
      }
    },
    async autoFix({ hasFixes }: { hasFixes: boolean }) {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        if (hasFixes) {
          await quickPick.executeCommand(WellKnownCommands.AutoFix)
          // TODO
          return
        }
        const overlayMessage = page.locator('.monaco-editor-overlaymessage')
        // Background diagnostics can cancel a manual code-action request before
        // it produces a result. Reinvoke only this no-fixes operation, bounded by
        // a total message wait, and keep transport/text failures visible.
        const deadline = Date.now() + 6000
        do {
          await quickPick.executeCommand(WellKnownCommands.AutoFix)
          const attemptDeadline = Math.min(deadline, Date.now() + 1500)
          do {
            if (await overlayMessage.isVisible()) {
              await expect(overlayMessage).toHaveText('No auto fixes available')
              return
            }
            await new Promise((resolve) => setTimeout(resolve, 50))
          } while (Date.now() < attemptDeadline)
        } while (Date.now() < deadline)
        await expect(overlayMessage).toBeVisible({ timeout: 1 })
        await expect(overlayMessage).toHaveText('No auto fixes available')
      } catch (error) {
        throw new VError(error, `Failed to execute auto fix`)
      }
    },
    async click(text: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const startTag = editor.locator('[class^="mtk"]', { hasText: text, nth: 0 })
        await startTag.click()
      } catch (error) {
        throw new VError(error, `Failed to click ${text}`)
      }
    },
    async clickCodeLens(text: string, timeout = 120_000) {
      try {
        await page.waitForIdle()
        const codeLens = page.locator('.codelens-decoration', { hasText: text })
        await expect(codeLens).toBeVisible({ timeout })
        await codeLens.click()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to click code lens ${text}`)
      }
    },
    async clickLink(text: string) {
      const modifier = IsMacos.isMacos(platform) ? { metaKey: true } : { ctrlKey: true }
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const linkText = editor.locator('[class*="detected-link"]', { hasText: text }).first()
        await expect(linkText).toBeVisible()
        await linkText.hover(modifier)
        const activeLink = editor.locator('.detected-link-active', { hasText: text }).first()
        await expect(activeLink).toBeVisible()
        await activeLink.click(modifier)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to click link ${text}`)
      }
    },
    async close() {
      try {
        const main = page.locator('[role="main"]')
        const tabs = main.locator('[role="tab"]')
        const currentCount = await tabs.count()
        if (currentCount === 0) {
          throw new Error('no open editor found')
        }
        await page.keyboard.press(KeyBindings.getCloseTab(platform))
        await expect(tabs).toHaveCount(currentCount - 1, {
          timeout: 3000,
        })
      } catch (error) {
        throw new VError(error, `Failed to close editor`)
      }
    },
    async closeAll() {
      try {
        await page.waitForIdle()
        const main = page.locator('[role="main"]')
        const tabs = main.locator('[role="tab"]')
        const currentCount = await tabs.count()
        if (currentCount === 0) {
          await page.waitForIdle()
          return
        }
        for (const key of KeyBindings.getCloseAllTabs(platform)) {
          await page.keyboard.press(key)
        }
        await expect(tabs).toHaveCount(0, {
          timeout: 4000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close all editors`)
      }
    },
    async closeAllEditorGroups() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.CloseAllEditorGroups)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close all editor groups`)
      }
    },
    async closeActiveEditorGroup() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('View: Close Editor Group')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close active editor group`)
      }
    },
    async shouldHavePendingChatEdits() {
      try {
        // the block above a changed line that shows the original text, notebooks are rendered outside of .part.editor
        const original = page.locator('.chat-editing-original-zone').first()
        await expect(original).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that the editor has pending chat edits`)
      }
    },
    async shouldHaveEditorGroupCount(count: number) {
      try {
        await expect(page.locator('.editor-group-container')).toHaveCount(count)
      } catch (error) {
        throw new VError(error, `Expected ${count} editor groups`)
      }
    },
    async closeAutoFix() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.show()
        await quickPick.hide()
        const overlayMessage = page.locator('.monaco-editor-overlaymessage')
        await expect(overlayMessage).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide auto fix`)
      }
    },
    async closeFind() {
      try {
        const findWidget = page.locator('.find-widget')
        const count = await findWidget.count()
        if (count === 0) {
          return
        }
        const className = await findWidget.getAttribute('class')
        const isVisible = className.includes('visible')
        if (!isVisible) {
          return
        }
        await expect(findWidget).toBeVisible()
        await expect(findWidget).toHaveClass('visible')
        const closeButton = findWidget.locator('[aria-label="Close (Escape)"]')
        await closeButton.click()
        await expect(findWidget).toHaveAttribute('aria-hidden', 'true')
      } catch (error) {
        throw new VError(error, `Failed to hide find widget`)
      }
    },
    async closeInspectedTokens() {
      try {
        const inspectWidget = page.locator('.token-inspect-widget')
        await expect(inspectWidget).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(inspectWidget).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed close inspect widget`)
      }
    },
    async closeOthers() {
      try {
        await page.waitForIdle()
        const main = page.locator('[role="main"]')
        const tabs = main.locator('[role="tab"]')
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewCloseOtherEditors)
        await expect(tabs).toHaveCount(1, {
          timeout: 4000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close other editors`)
      }
    },
    async closePeekDefinition() {
      try {
        await page.waitForIdle()
        const widget = page.locator('.peekview-widget')
        await expect(widget).toBeVisible()
        await page.waitForIdle()
        await page.keyboard.press('Escape')
        await page.waitForIdle()
        await expect(widget).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide peek definition`)
      }
    },
    async cursorRight() {
      try {
        await page.keyboard.press('ArrowRight')
      } catch (error) {
        throw new VError(error, `Failed to move cursor right`)
      }
    },
    async deleteAll() {
      try {
        await page.waitForIdle()
        await this.selectAll({ viaKeyBoard: true })
        await page.waitForIdle()
        await page.keyboard.press('Delete')
        await page.waitForIdle()
        await page.waitForIdle()
        await this.shouldHaveText('')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to delete all`)
      }
    },
    async deleteCharactersLeft({ count }: { count: number }) {
      try {
        for (let i = 0; i < count; i++) {
          await page.waitForIdle()
          await page.keyboard.press('Backspace')
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to delete character left`)
      }
    },
    async deleteCharactersRight({ count }: { count: number }) {
      try {
        await page.waitForIdle()
        for (let i = 0; i < count; i++) {
          await page.keyboard.press('Delete')
          await page.waitForIdle()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to delete character right`)
      }
    },
    async disableReadonly() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.DisableReadonly)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to disable readonly mode`)
      }
    },
    async disableStickyScroll() {
      try {
        await page.waitForIdle()
        const stickyWidget = page.locator('.sticky-widget')
        const count = await stickyWidget.count()
        if (count === 0) {
          return
        }
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleEditorStickyScroll)
        await expect(stickyWidget).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to disable sticky scroll`)
      }
    },
    async disableVersionLens() {
      try {
        await page.waitForIdle()
        // Newer Version Lens releases label the toggle "Hide release versions".
        const button = page.locator(
          '.action-label[aria-label="Hide dependency versions"], .action-label[aria-label^="Hide release versions"]',
        )
        await expect(button).toBeVisible()
        await button.click()
        await page.waitForIdle()
        const codeLens = page.locator('[widgetid^="codelens.widget"]').first()
        await expect(codeLens).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to disable version lens`)
      }
    },
    async dropText(text: string) {
      try {
        await page.waitForIdle()
        await page.evaluate({
          expression: `(() => {
            const target = document.querySelector('.editor-instance .view-lines')
            if (!target) {
              throw new Error('Editor not found')
            }
            const { left, top } = target.getBoundingClientRect()
            const dataTransfer = new DataTransfer()
            dataTransfer.setData('text/plain', ${JSON.stringify(text)})
            target.dispatchEvent(
              new DragEvent('drop', { bubbles: true, cancelable: true, clientX: left + 8, clientY: top + 8, dataTransfer, shiftKey: true }),
            )
          })()`,
        })
      } catch (error) {
        throw new VError(error, `Failed to drop text into editor`)
      }
    },
    async duplicateSelection() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.DuplicateSelection)
      } catch (error) {
        throw new VError(error, `Failed to duplicate selection`)
      }
    },
    async enable2x2GridView() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.EditorGridLayout)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to enable editor grid layout`)
      }
    },
    async enableSingleColumnLayout() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.EditorLayoutSingle)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to enable single-column editor layout`)
      }
    },
    async enableReadonly() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.EnableReadonly)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to enable readonly mode`)
      }
    },
    async enableStickyScroll() {
      try {
        await page.waitForIdle()
        const stickyWidget = page.locator('.sticky-widget')
        const count = await stickyWidget.count()
        if (count > 0) {
          return
        }
        await expect(stickyWidget).toBeHidden()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleEditorStickyScroll)
        await expect(stickyWidget).toHaveCount(count + 1)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to enable sticky scroll`)
      }
    },
    async enableVersionLens() {
      try {
        await page.waitForIdle()
        // Newer Version Lens releases label the toggle "Show release versions".
        const button = page.locator(
          '.action-label[aria-label="Show dependency versions"], .action-label[aria-label^="Show release versions"]',
        )
        await expect(button).toBeVisible()
        await button.click()
        await page.waitForIdle()
        const codeLens = page.locator('[widgetid^="codelens.widget"]').first()
        await expect(codeLens).toBeVisible({
          timeout: 10_000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to enable version lens`)
      }
    },
    async expandSelection() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ExpandSelection)
        await page.waitForIdle()
        await page.keyboard.press('Control+L')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select line`)
      }
    },
    async findAllReferences() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.FindAllReferences)
      } catch (error) {
        throw new VError(error, `Failed to find all references`)
      }
    },
    async focus() {
      const editor = page.locator('.editor-instance')
      await expect(editor).toBeVisible()
      // Input mode depends on build quality and settings and can change after focus.
      const editorInput = editor.locator(':is(.native-edit-context, .inputarea)').first()
      await editorInput.focus()
      await expect(editor).toBeFocused({ descendantSelector: ':is(.native-edit-context, .inputarea)' })
    },
    async focusBottomEditorGroup() {
      try {
        const quickpick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickpick.executeCommand(WellKnownCommands.FocusBelowEditorGroup)
      } catch (error) {
        throw new VError(error, `Failed to focus bottom editor group`)
      }
    },
    async focusLeftEditorGroup() {
      try {
        const quickpick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickpick.executeCommand(WellKnownCommands.FocusLeftEditorGroup)
      } catch (error) {
        throw new VError(error, `Failed to focus left editor group`)
      }
    },
    async focusRightEditorGroup() {
      try {
        const quickpick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickpick.executeCommand(WellKnownCommands.FocusRightEditorGroup)
      } catch (error) {
        throw new VError(error, `Failed to focus right editor group`)
      }
    },
    async focusTopEditorGroup() {
      try {
        const quickpick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickpick.executeCommand(WellKnownCommands.FocusAboveEditorGroup)
      } catch (error) {
        throw new VError(error, `Failed to focus top editor group`)
      }
    },
    async fold() {
      try {
        await page.waitForIdle()
        const inlineFolded = page.locator('.inline-folded')
        await expect(inlineFolded).toBeHidden()
        await page.waitForIdle()
        const collapsedIcon = page.locator('.codicon-folding-collapsed').first()
        await expect(collapsedIcon).toBeHidden()
        await page.waitForIdle()
        const foldingIcon = page.locator('.codicon-folding-expanded').first()
        await expect(foldingIcon).toBeVisible()
        await page.waitForIdle()
        const firstIcon = foldingIcon.first()
        await firstIcon.click()
        await page.waitForIdle()
        await expect(inlineFolded).toBeVisible()
        await page.waitForIdle()
        await expect(collapsedIcon).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to fold editor`)
      }
    },
    async foldAll() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Fold All')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to fold all`)
      }
    },
    async format() {
      try {
        const quickpick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickpick.executeCommand(WellKnownCommands.FormatDocument)
      } catch (error) {
        throw new VError(error, `Failed to format file`)
      }
    },
    async goToDefinition() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GoToDefintiion)
      } catch (error) {
        throw new VError(error, `Failed to go to definition`)
      }
    },
    async goToEndOfLine() {
      try {
        await page.waitForIdle()
        await page.keyboard.press('End')
        await page.waitForIdle()
        // TODO verify that cursor is actually at that position
      } catch (error) {
        throw new VError(error, `Failed to set cursor to end of line`)
      }
    },
    async goToFile({ column, file, line }: { column: number; file: string; line: number }) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.GoToFile, {
          stayVisible: true,
        })
        const input = `${file}:${line}:${column}`
        await quickPick.type(input)
        await quickPick.select(file)
      } catch (error) {
        throw new VError(error, `Failed to go to file ${file}`)
      }
    },
    async goToNextSymbolFromResult() {
      try {
        await page.waitForIdle()
        await page.keyboard.press(KeyBindings.F12)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to go to next symbol`)
      }
    },
    async goToSourceDefinition({ hasDefinition }: { hasDefinition: boolean }) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.TypeScriptGoToSourceDefinition)
        if (hasDefinition) {
          // TODO
        } else {
          const notification = page.locator('[role="dialog"][aria-label^="Error: No source definitions found."]')
          await expect(notification).toBeVisible()
        }
      } catch (error) {
        throw new VError(error, `Failed to go to source definition`)
      }
    },
    async hideBreadCrumbs() {
      try {
        await page.waitForIdle()
        const breadcrumbs = page.locator('.monaco-breadcrumbs')
        const count = await breadcrumbs.count()
        if (count === 0) {
          return
        }
        await expect(breadcrumbs).toBeVisible()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleBreadCrumbs)
        await expect(breadcrumbs).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide breadcrumbs`)
      }
    },
    async hideColorPicker() {
      try {
        await page.waitForIdle()
        const colorPicker = page.locator('.standalone-colorpicker-body')
        await expect(colorPicker).toBeVisible()
        await page.waitForIdle()
        const closeButton = colorPicker.locator('.button.close-icon')
        await expect(closeButton).toBeVisible()
        await page.waitForIdle()
        await closeButton.click()
        await expect(colorPicker).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide color picker`)
      }
    },
    async hideDebugHover() {
      try {
        const debugHover = page.locator('.debug-hover-widget')
        await expect(debugHover).toBeVisible()
        await page.waitForIdle()
        await page.keyboard.press('Escape')
        await expect(debugHover).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide debug hover`)
      }
    },
    async hideInlineChat() {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const chat = page.locator('.chat-widget')
        await expect(chat).toBeVisible()
        await page.waitForIdle()
        await page.keyboard.press('Escape')
        await page.waitForIdle()
        await expect(chat).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide inline chat`)
      }
    },
    async hideMinimap() {
      try {
        const minimap = page.locator('.minimap')
        await expect(minimap).toBeVisible()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleMinimap)
        await expect(minimap).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide minimap`)
      }
    },
    async hideSourceAction() {
      try {
        const sourceAction = page.locator('[aria-label="Action Widget"]')
        await expect(sourceAction).toBeVisible()
        await page.waitForIdle()
        await page.keyboard.press('Escape')
        await expect(sourceAction).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide source action`)
      }
    },
    async hideSourceActionEmpty() {
      try {
        await page.waitForIdle()
        const overlayMessage = page.locator('.monaco-editor-overlaymessage')
        await expect(overlayMessage).toBeVisible()
        for (let i = 0; i < 5; i++) {
          await page.waitForIdle()
          const count = await overlayMessage.count()
          if (count === 0) {
            break
          }
          await page.keyboard.press('Escape')
        }
        await expect(overlayMessage).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide empty source action`)
      }
    },
    async hover(hoverText: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        const tooltip = editor.locator('.monaco-hover')
        await expect(tooltip).toBeHidden()
        await page.waitForIdle()
        await quickPick.executeCommand(WellKnownCommands.ShowOrFocusHover, {
          pressKeyOnce: true,
        })
        await expect(tooltip).toBeVisible()
        await page.waitForIdle()
        await expect(tooltip).toHaveText(hoverText)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hover ${hoverText}`)
      }
    },
    async inspectTokens() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.DeveloperInspectTokensAndScopes)
        const inspectWidget = page.locator('.token-inspect-widget')
        await expect(inspectWidget).toBeVisible()
        await this.focus()
      } catch (error) {
        throw new VError(error, `Failed inspect tokens`)
      }
    },
    async moveScrollBar(y: number, expectedScrollBarY: number) {
      try {
        await page.mouse.mockPointerEvents()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const scrollbar = editor.locator('.scrollbar.vertical').first()
        await scrollbar.hover()
        await page.waitForIdle()
        const scrollBarVisible = editor.locator('.scrollbar.visible.scrollbar.vertical')
        await expect(scrollBarVisible).toBeVisible()
        await page.waitForIdle()
        const scrollbarSlider = scrollbar.locator('.slider')
        const elementBox1 = await scrollbarSlider.boundingBox()
        if (!elementBox1) {
          throw new Error('Unable to find bounding box on element')
        }

        const elementCenterX = elementBox1.x + elementBox1.width / 2
        const elementCenterY = elementBox1.y + elementBox1.height / 2

        const xOffset = 0
        const yOffset = y

        await scrollbarSlider.hover()
        await page.mouse.move(elementCenterX, elementCenterY)
        await page.mouse.down()
        await expect(scrollbarSlider).toHaveClass('slider active')
        await page.waitForIdle()
        await page.mouse.move(elementCenterX + xOffset, elementCenterY + yOffset)
        await page.waitForIdle()
        await page.mouse.up()

        await expect(scrollbarSlider).toHaveCss('top', `${expectedScrollBarY}px`)
      } catch (error) {
        throw new VError(error, `Failed to scroll in editor`)
      }
    },
    async moveToNewWindow() {
      return this.openNewWindowViaCommand(WellKnownCommands.MoveEditorToNewWindow)
    },
    async openNewWindowViaCommand(command: string) {
      try {
        const electron = Electron.create({ electronApp, expect, ideVersion, page, platform, VError })

        // Get window IDs before moving editor to a new window
        const windowIdsBeforeRaw = await electron.getWindowIds()
        const windowIdsBefore = Array.isArray(windowIdsBeforeRaw) ? windowIdsBeforeRaw : []

        await page.waitForIdle()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(command)

        // Wait for a new window ID to appear using the same logic as Workbench.waitForWindowToShow
        const newWindowId = await this.waitForNewWindow(windowIdsBefore, electron)

        await page.waitForIdle()

        // Return an object for manipulating the new window
        return {
          async close() {
            try {
              await electron.closeWindow(newWindowId)
            } catch (error) {
              throw new VError(error, `Failed to close new window`)
            }
          },
        }
      } catch (error) {
        throw new VError(error, `Failed to open new window with command "${command}"`)
      }
    },
    async newEditorGroupBottom() {
      const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
      await quickPick.executeCommand(WellKnownCommands.NewEditorGroupBottom)
    },
    async newEditorGroupLeft() {
      const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
      await quickPick.executeCommand(WellKnownCommands.NewEditorGroupLeft)
    },
    async newEditorGroupRight() {
      const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
      await quickPick.executeCommand(WellKnownCommands.NewEditorGroupRight)
    },
    async newEditorGroupTop() {
      const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
      await quickPick.executeCommand(WellKnownCommands.NewEditorGroupTop)
    },
    async newTextFile() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.NewUntitledTextFile)
        const tab = page.locator('[role="tab"][data-resource-name="Untitled-1"]')
        await expect(tab).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to create new untitled text file`)
      }
    },
    async open(fileName: string, options?: any) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.openFile(fileName)
        const tab = page.locator(`.tab[data-resource-name=${JSON.stringify(basename(fileName))}]`)
        await expect(tab).toBeVisible()
        await page.waitForIdle()
        if (isNotebook(fileName)) {
          await this.waitForNoteBookReady()
        } else if (isImage(fileName)) {
          await this.waitForImageReady()
        } else if (options?.hasWarning) {
          await this.waitForWarning()
        } else if (isVideo(fileName)) {
          await this.waitForVideoReady(options?.hasError)
        } else if (isBinary(fileName)) {
          await this.waitForBinaryReady()
        } else if (options?.hasError) {
          // TODO
          throw new Error(`not implemented`)
        } else {
          await this.waitforTextFileReady(fileName)
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open editor ${fileName}`)
      }
    },
    async openFind() {
      try {
        await page.waitForIdle()
        const findWidget = page.locator('.find-widget')
        const count = await findWidget.count()
        if (count > 0) {
          await expect(findWidget).toHaveAttribute('aria-hidden', 'true')
        }
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.Find)
        await page.waitForIdle()
        await expect(findWidget).toBeVisible()
        await expect(findWidget).toHaveClass('visible')
      } catch (error) {
        throw new VError(error, `Failed to show find widget`)
      }
    },
    async openSettingsJson() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Preferences: Open User Settings (JSON)')
        await this.switchToTab('settings.json')
      } catch (error) {
        throw new VError(error, `Failed to open settings JSON`)
      }
    },
    async peekDefinition({ itemCount }: { itemCount: number }) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.PeekDefinition)
        const widget = page.locator('.peekview-widget')
        await expect(widget).toBeVisible()
        const refs = widget.locator('.ref-tree .monaco-list-row')
        await expect(refs).toHaveCount(itemCount)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open peek definition`)
      }
    },
    // tab tab-actions-right sizing-fit has-icon active selected tab-border-bottom tab-border-top sticky sticky-normal
    // tab tab-actions-right sizing-fit has-icon active selected tab-border-bottom tab-border-top
    async pin() {
      try {
        const tabsContainer = page.locator('.tabs-and-actions-container')
        await expect(tabsContainer).toBeVisible()
        const activeTab = tabsContainer.locator('.tab.active')
        await expect(activeTab).notToHaveClass('sticky-normal')
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.PinEditor)
        await page.waitForIdle()
        await expect(activeTab).toHaveClass('sticky-normal')
      } catch (error) {
        throw new VError(error, `Failed to pin editor`)
      }
    },
    async press(key: string) {
      try {
        await page.waitForIdle()
        await page.keyboard.press(key)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to press key ${key}`)
      }
    },
    async reloadWebViews({ expectViews }: { expectViews: readonly string[] }) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ReloadWebViews)
        await page.waitForIdle()
        // TODO need to wait for subframe to be
        // destroyed and recreated. currently it thinks
        // the previous iframe is visible, which it is
        // but then it gets destroyed and doesn't check
        // for the new iframe
        await new Promise((resolve) => {
          setTimeout(resolve, 2000)
        })
        for (const view of expectViews) {
          // TODO check view matching tab
          if (view.endsWith('.svg')) {
            const webView = WebView.create({ electronApp, expect, ideVersion, page, platform, VError })
            const subFrame = await webView.shouldBeVisible2({
              extensionId: `vscode.media-preview`,
              hasLineOfCodeCounter: false,
            })
            await subFrame.waitForIdle()
            const img = subFrame.locator('img')
            await expect(img).toBeVisible()
            await subFrame.waitForIdle()
          }
        }
      } catch (error) {
        throw new VError(error, `Failed to reload webviews`)
      }
    },
    async removeAllBreakpoints() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RemoveAllBreakpoints)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to remove all breakpoints`)
      }
    },
    async removeBreakPoint(lineNumber: number) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.part.editor .editor-instance')
        const lineNumberElement = editor.locator(`.margin-view-overlays > div:nth(${lineNumber - 1})`)
        await expect(lineNumberElement).toBeVisible()
        const breakpoint = editor.locator('.glyph-margin-widgets .codicon-debug-breakpoint')
        await expect(breakpoint).toBeVisible()
        await breakpoint.click()
        await expect(breakpoint).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed remove breakpoint`)
      }
    },
    async rename(newText: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RenameSymbol)
        const renameInput = page.locator('.rename-input')
        await expect(renameInput).toBeVisible()
        await expect(renameInput).toBeFocused()
        await renameInput.type(newText)
        await page.waitForIdle()
        await page.keyboard.press('Enter')
      } catch (error) {
        throw new VError(error, `Failed to rename text ${newText}`)
      }
    },
    async renameCancel(newText: string) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RenameSymbol)
        const renameInput = page.locator('.rename-input')
        await expect(renameInput).toBeVisible()
        await expect(renameInput).toBeFocused()
        await renameInput.type(newText)
        await page.keyboard.press('Escape')
      } catch (error) {
        throw new VError(error, `Failed to rename cancel ${newText}`)
      }
    },
    async renameWithPreview(newText: string) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RenameSymbol)
        const renameInput = page.locator('.rename-input')
        await page.waitForIdle()
        await expect(renameInput).toBeVisible()
        await expect(renameInput).toBeFocused()
        await page.waitForIdle()
        await renameInput.type(newText)
        await page.waitForIdle()
        await page.keyboard.press('Control+Enter')
        await page.waitForIdle()
        const refactorPreview = page.locator('.panel#refactorPreview')
        await expect(refactorPreview).toBeVisible()
        const applyButton = refactorPreview.locator('.monaco-button', { hasText: 'Apply' })
        await expect(applyButton).toBeVisible()
        await page.waitForIdle()
        await applyButton.click()
        await page.waitForIdle()
        await expect(refactorPreview).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to rename with preview ${newText}`)
      }
    },
    async replaceText({ newText }: { newText: string }) {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RenameSymbol)
        const renameInput = page.locator('.rename-input')
        await expect(renameInput).toBeVisible()
        await expect(renameInput).toBeFocused()
        await renameInput.type(newText)
        await page.waitForIdle()
        await page.keyboard.press('Enter')
      } catch (error) {
        throw new VError(error, `Failed to replace text ${newText}`)
      }
    },
    async replaceActiveLineAndSave({ replacement }: { replacement: string }) {
      try {
        const modifier = IsMacos.isMacos(platform) ? 'Meta' : 'Control'
        const dirtyTabs = page.locator('.tab.dirty')
        const editContext = page.locator('.editor-instance .native-edit-context')
        await editContext.focus()
        await page.keyboard.press(`${modifier}+A`)
        await page.keyboard.type(replacement)
        await expect(dirtyTabs).toHaveCount(1, { timeout: 10_000 })
        await editContext.focus()
        await page.keyboard.press(`${modifier}+S`)
        await expect(dirtyTabs).toHaveCount(0, { timeout: 10_000 })
      } catch (error) {
        throw new VError(error, `Failed to replace and save the active editor line`)
      }
    },
    async revertAndClose() {
      try {
        await page.waitForIdle()
        const tabs = page.locator('[role="main"] [role="tab"]')
        const currentCount = await tabs.count()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewRevertAndCloseEditor)
        await expect(tabs).toHaveCount(currentCount - 1)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to revert and close editor`)
      }
    },
    async save(options?: { viaKeyBoard: boolean }) {
      try {
        if (options?.viaKeyBoard) {
          await page.waitForIdle()
          await page.keyboard.press('Control+S')
          await page.waitForIdle()
          const dirtyTabs = page.locator('.tab.dirty')
          await expect(dirtyTabs).toHaveCount(0)
          await page.waitForIdle()
        } else {
          const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
          await quickPick.executeCommand(WellKnownCommands.FileSave)
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to save file`)
      }
    },
    async saveAll() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.FileSaveAll)
        await page.waitForIdle()
        const dirtyTabs = page.locator('.tab.dirty')
        await expect(dirtyTabs).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to save all files`)
      }
    },
    async scrollDown({ viaKeyBoard = false } = {}) {
      try {
        if (viaKeyBoard) {
          await page.keyboard.press(IsMacos.isMacos(platform) ? 'Meta+ArrowDown' : 'Control+End')
          return
        }
        await page.waitForIdle()
        await this.selectAll({ viaKeyBoard: false })
        await page.waitForIdle()
        await page.keyboard.press('ArrowRight')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll down in editor`)
      }
    },
    async scrollUp() {
      try {
        await page.waitForIdle()
        await this.selectAll({ viaKeyBoard: false })
        await page.waitForIdle()
        await page.keyboard.press('ArrowLeft')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll up in editor`)
      }
    },
    async select(text: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        const element = editor.locator('[class^="mtk"]', { hasText: text }).first()
        await expect(element).toBeVisible()
        await page.waitForIdle()
        await expect(element).toHaveText(text)
        await page.waitForIdle()
        await element.dblclick()
        await page.waitForIdle()
        const selection = page.locator('.selected-text')
        await expect(selection).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select ${text}`)
      }
    },
    async selectAll({ viaKeyBoard = false }: { viaKeyBoard?: boolean } = {}) {
      try {
        if (viaKeyBoard) {
          await page.waitForIdle()
          await page.keyboard.press('Control+A')
          await page.waitForIdle()
          return
        }
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.SelectAll)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select all`)
      }
    },
    async selectLine() {
      try {
        await page.waitForIdle()
        await page.keyboard.press('Control+L')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select line`)
      }
    },
    async selectRefactor(actionText: string) {
      try {
        await page.waitForIdle()
        const widget = page.locator('.action-widget')
        await expect(widget).toBeVisible()
        await page.waitForIdle()
        const list = widget.locator('.monaco-list')
        await expect(list).toBeVisible()
        await page.waitForIdle()
        await expect(list).toBeFocused()
        await page.waitForIdle()
        // Newer VS Code versions append the action group to the label, e.g. "Extract to function in global scope, Extract".
        const actionItem = widget.locator(`.monaco-list-row[aria-label^="${actionText}"]`).first()
        await expect(actionItem).toBeVisible({ timeout: 10_000 })
        await actionItem.click()
        await page.waitForIdle()
        await expect(widget).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select refactor action "${actionText}"`)
      }
    },
    async selectSourceAction(actionText: string) {
      try {
        await page.waitForIdle()
        const sourceAction = page.locator('[aria-label="Action Widget"]')
        await expect(sourceAction).toBeVisible()
        await page.waitForIdle()
        // Newer VS Code versions render source actions as list rows labelled with their group, e.g. "Organize Imports, Source Action".
        const actionItem = sourceAction.locator(`.monaco-list-row[aria-label^="${actionText}"]`).first()
        await expect(actionItem).toBeVisible({ timeout: 10_000 })
        await actionItem.click()
        await page.waitForIdle()
        await expect(sourceAction).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select source action "${actionText}"`)
      }
    },
    async setBreakpoint(lineNumber: number) {
      try {
        const editor = page.locator('.part.editor .editor-instance')
        const lineNumberElement = editor.locator(`.margin-view-overlays > div:nth(${lineNumber - 1})`)
        await expect(lineNumberElement).toBeVisible()
        const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
        await contextMenu.open(lineNumberElement)
        await contextMenu.select('Add Breakpoint')
      } catch (error) {
        throw new VError(error, `Failed set breakpoint`)
      }
    },
    async setCursor(line: number, column: number) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.show({
          pressKeyOnce: true,
        })
        await page.waitForIdle()
        await quickPick.type(`:${line}:${column}`)
        await page.waitForIdle()
        if (typeof ideVersion === 'object' && 'minor' in ideVersion && ideVersion.minor >= 105) {
          await quickPick.select(`Press 'Enter' to go to line ${line} at column ${column}.`)
        } else {
          await quickPick.select(`Go to line ${line} and character ${column}.`)
        }
        await page.waitForIdle()
        // TODO verify that cursor is actually at that position
      } catch (error) {
        throw new VError(error, `Failed to set cursor`)
      }
    },
    async setLanguageMode(languageId: string) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ChangeLanguageMode, {
          pressKeyOnce: true,
          stayVisible: true,
        })
        await page.waitForIdle()
        await quickPick.type(languageId)
        await page.waitForIdle()
        await quickPick.select(languageId)
        await page.waitForIdle()
        // TODO verify that language mode has actually changed
      } catch (error) {
        throw new VError(error, `Failed to change language mode`)
      }
    },
    async setLogpoint(lineNumber: number, logMessage: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.part.editor .editor-instance')
        const lineNumberElement = editor.locator(`.margin-view-overlays > div:nth(${lineNumber - 1})`)
        await expect(lineNumberElement).toBeVisible()
        const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
        await contextMenu.open(lineNumberElement)
        await page.waitForIdle()
        await contextMenu.select('Add Logpoint...')
        await page.waitForIdle()
        const logpointInput = page.locator('.breakpoint-widget .inputContainer .native-edit-context')
        await expect(logpointInput).toBeVisible()
        await page.waitForIdle()
        await expect(logpointInput).toBeVisible()
        await page.waitForIdle()
        await expect(logpointInput).toBeFocused()
        await logpointInput.type(logMessage)
        await page.waitForIdle()
        await page.keyboard.press('Enter')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set logpoint`)
      }
    },
    async shouldHaveActiveLineNumber(value: number) {
      try {
        const stringValue = `${value}`
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const lineNumber = editor.locator('.active-line-number')
        await expect(lineNumber).toHaveText(stringValue)
      } catch (error) {
        throw new VError(error, `Failed to verify active line number ${value}`)
      }
    },
    async shouldHaveBreadCrumb(text: string) {
      await page.waitForIdle()
      const breadCrumb = page.locator(`.monaco-breadcrumb-item`, {
        hasText: text,
      })
      await expect(breadCrumb).toBeVisible({ timeout: 10_000 })
      await page.waitForIdle()
    },
    async shouldHaveBreadCrumbs() {
      try {
        await page.waitForIdle()
        const breadcrumbs = page.locator('.monaco-breadcrumbs')
        await expect(breadcrumbs).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that breadcrumbs are visible`)
      }
    },
    async shouldHaveCodeLens(options?: { timeout?: number }) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const timeout = options?.timeout || 25_000
        await page.waitForIdle({ timeout: 10_000 })
        const codeLens = page.locator('.codelens-decoration')
        await expect(codeLens).toBeVisible({ timeout })
      } catch (error) {
        throw new VError(error, `Failed to verify code lens is visible`)
      }
    },
    async shouldHaveCodeLensWithVersion(options?: { timeout?: number }) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const timeout = options?.timeout || 25_000
        await page.waitForIdle({ timeout: 10_000 })
        const codeLens = page.locator('.codelens-decoration')
        await expect(codeLens).toBeVisible({ timeout })
        const codeLensText = await codeLens.textContent()
        const hasVersionInfo =
          codeLensText && (codeLensText.includes('latest') || codeLensText.includes('update') || codeLensText.match(/\d+\.\d+\.\d+/))
        if (!hasVersionInfo) {
          throw new Error(`Expected code lens to show version information, but got: ${codeLensText || 'null'}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to verify code lens shows version information`)
      }
    },
    async shouldHaveUnicodeHighlight() {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const unicodeHighlight = editor.locator('.unicode-highlight').first()
        await expect(unicodeHighlight).toBeVisible({
          timeout: 5000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify Unicode highlighting`)
      }
    },
    async shouldHaveDirtyTabs(names: readonly string[]) {
      try {
        await page.waitForIdle()
        const main = page.locator('[role="main"]')
        await expect(main.locator('[role="tab"]')).toHaveCount(names.length)
        await expect(main.locator('[role="tab"].dirty')).toHaveCount(names.length)
        for (const name of names) {
          await expect(main.locator(`[role="tab"].dirty[data-resource-name=${JSON.stringify(name)}]`)).toBeVisible()
        }
      } catch (error) {
        throw new VError(error, `Failed to verify dirty tabs ${names.join(', ')}`)
      }
    },
    async shouldHaveCursor(estimate: string) {
      try {
        await page.waitForIdle()
        const cursor = page.locator('.cursor')
        await expect(cursor).toBeVisible()
        await expect(cursor).toHaveCss('left', estimate)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed cursor assertion`)
      }
    },
    async shouldHaveCursorPosition(text: string) {
      try {
        await page.waitForIdle()
        const selectionStatus = page.locator('#status\\.editor\\.selection .statusbar-item-label')
        await expect(selectionStatus).toHaveText(text)
      } catch (error) {
        throw new VError(error, `Failed to verify cursor position ${text}`)
      }
    },
    async shouldHaveEmptySelection() {
      try {
        const selection = page.locator('.selected-text')
        await expect(selection).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify editor selection`)
      }
    },
    async shouldHaveError(fileName: string) {
      try {
        await page.waitForIdle()
        const tab = page.locator(`[role="tab"][aria-label="${fileName}"]`)
        await expect(tab).toBeVisible()
        const tabLabel = tab.locator('.monaco-icon-label')
        await expect(tabLabel).toBeVisible()
        await expect(tabLabel).toHaveAttribute('aria-label', /1 problem in this file/, {
          timeout: 60_000,
        })
      } catch (error) {
        throw new VError(error, `Failed to wait for editor error`)
      }
    },
    async shouldHaveExceptionWidget() {
      try {
        await page.waitForIdle()
        const exceptionWidget = page.locator('.exception-widget')
        await expect(exceptionWidget).toBeVisible({ timeout: 20_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to find exception widget`)
      }
    },
    async shouldHaveFile(fileName: string) {
      try {
        await page.waitForIdle()
        const baseName = basename(fileName)
        const editor = page.locator(`.editor-instance[aria-label^="${baseName}"]`)
        await expect(editor).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify editor`)
      }
    },
    async shouldHaveFoldingGutter(enabled: boolean) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        if (enabled) {
          const foldingIcon = page.locator('.codicon-folding-expanded').first()
          await expect(foldingIcon).toBeVisible()
        } else {
          const foldingIcon = page.locator('.codicon-folding-expanded').first()
          await expect(foldingIcon).toBeHidden()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify folding gutter`)
      }
    },
    async shouldHaveFontFamily(fontFamily: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.monaco-editor[data-uri$="file.txt"]')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const token = page.locator('.mtk1')
        await expect(token).toBeVisible()
        await page.waitForIdle()
        await expect(token).toHaveCss(`font-family`, new RegExp(`^${fontFamily}`))
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify font family`)
      }
    },
    async shouldHaveFontSize(expectedFontSize: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const line = editor.locator('.view-lines')
        await expect(line).toHaveCss('font-size', expectedFontSize)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to check font size`)
      }
    },
    async shouldHaveInlineCompletion(expectedText: string) {
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const inlineCompletion = editor.locator('.ghost-text, .inline-suggestion-text, [class*="ghost-text"], [class*="inline-suggestion"]')
        await expect(inlineCompletion).toBeVisible({
          timeout: 10_000,
        })
        await page.waitForIdle()
        await expect(inlineCompletion).toHaveText(expectedText, {
          timeout: 1000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify inline completion with text "${expectedText}"`)
      }
    },
    async shouldHaveInspectedToken(name: string) {
      try {
        const inspectedToken = page.locator('h2.tiw-token')
        await expect(inspectedToken).toHaveText(name)
      } catch (error) {
        throw new VError(error, `Failed verify inspected token`)
      }
    },
    async shouldHaveLightBulb() {
      try {
        await page.waitForIdle()
        const spark = page.locator('.codicon.codicon-gutter-lightbulb-aifix-auto-fix')
        await expect(spark).toBeVisible({
          timeout: 20_000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify lightbulb`)
      }
    },
    async shouldHaveMinimap() {
      try {
        await page.waitForIdle()
        const minimap = page.locator('.minimap')
        await expect(minimap).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that minimap is visible`)
      }
    },
    async shouldHaveOverlayMessage(message: string) {
      try {
        const messageElement = page.locator('.monaco-editor-overlaymessage')
        await expect(messageElement).toBeVisible()
        await expect(messageElement).toHaveText(message)
      } catch (error) {
        throw new VError(error, `Failed to check overlay message with text "${message}"`)
      }
    },
    async shouldHaveSelectedCharacters(count: number) {
      try {
        await page.waitForIdle()
        const statusBarItem = page.locator('#status\\.editor\\.selection')
        await expect(statusBarItem).toBeVisible()
        await page.waitForIdle()
        await expect(statusBarItem).toHaveText(new RegExp(`\\(${count} selected\\)`))
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify selected character count`)
      }
    },
    async shouldHaveSelection(left: string, width: string) {
      try {
        const selection = page.locator('.selected-text')
        await expect(selection).toBeVisible()
        await expect(selection).toHaveCSS('left', left)
        await expect(selection).toHaveCSS('width', width)
      } catch (error) {
        throw new VError(error, `Failed to verify editor selection`)
      }
    },
    async shouldHaveSemanticToken(type: string) {
      try {
        await page.waitForIdle()
        const inspectWidget = page.locator('.token-inspect-widget')
        await expect(inspectWidget).toBeVisible()
        await page.waitForIdle()
        const semanticSection = inspectWidget.locator('.tiw-semantic-token-info, [class*="semantic-token"], [class*="semantic"]')
        const count = await semanticSection.count()
        if (count > 0) {
          await expect(semanticSection.first()).toBeVisible({ timeout: 5000 })
          return
        }
        let widgetText = await inspectWidget.textContent()
        if (!widgetText) {
          throw new Error(`Token inspector widget has no text content`)
        }
        const hasSemanticTokenType = widgetText.toLowerCase().includes('semantic token type')
        const hasSemanticInfo = widgetText.toLowerCase().includes('semantic')
        if (!hasSemanticTokenType && !hasSemanticInfo) {
          for (let i = 0; i < 10; i++) {
            await page.waitForIdle()
            widgetText = await inspectWidget.textContent()
            const hasSemantic =
              widgetText && (widgetText.toLowerCase().includes('semantic token type') || widgetText.toLowerCase().includes('semantic'))
            if (hasSemantic) {
              return
            }
          }
          throw new Error(`Semantic token information not found in token inspector. Widget text: ${widgetText}`)
        }
      } catch (error) {
        throw new VError(error, `Failed to verify semantic token ${type}`)
      }
    },
    async shouldHaveSpark() {
      try {
        await page.waitForIdle()
        const spark = page.locator('.codicon.codicon-gutter-lightbulb-sparkle-filled')
        await expect(spark).toBeVisible({
          timeout: 20_000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify spark`)
      }
    },
    async shouldHaveInlineTestOutput(text: string, { timeout = 10_000 }: { timeout?: number } = {}) {
      try {
        await page.waitForIdle()
        const output = page.locator('.editor-instance .test-message-inline-content', { hasText: text })
        await expect(output).toBeVisible({ timeout })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify inline test output ${text}`)
      }
    },
    async shouldHaveSquigglyError() {
      try {
        await page.waitForIdle()
        const squiggle = page.locator('.squiggly-error')
        await expect(squiggle).toBeVisible({
          timeout: initialDiagnosticTimeout,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify squiggly error`)
      }
    },
    async shouldHaveText(text: string, fileName?: string, groupId?: number) {
      try {
        await page.waitForIdle()
        let editor
        if (fileName) {
          const baseName = basename(fileName)
          if (groupId) {
            editor = page.locator(`.editor-instance[aria-label="${baseName}, Editor Group ${groupId}"]`)
          } else {
            editor = page.locator(`.editor-instance[aria-label^="${baseName}"]`)
          }
        } else {
          editor = page.locator(`.editor-instance`)
        }
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const editorLines = editor.locator('.view-lines')
        await expect(editorLines).toBeVisible()
        await page.waitForIdle()
        const actualText = text.replaceAll(Character.NewLine, Character.EmptyString).replaceAll(Character.Space, Character.NonBreakingSpace)
        await expect(editorLines).toHaveText(actualText, {
          timeout: 3000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify editor text ${text}`)
      }
    },
    async shouldContainText(text: string) {
      const lines = page.locator('.monaco-editor .view-lines')
      await expect(lines).toBeVisible()
      const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', Character.NonBreakingSpace)
      await expect(lines).toHaveText(new RegExp(escaped))
    },
    async shouldHaveToken(text: string, color: string) {
      await page.waitForIdle()
      const token = page.locator(`[class^="mtk"]`, {
        hasText: text,
      })
      await expect(token).toHaveCss('color', color)
      await page.waitForIdle()
    },
    async shouldHaveVisibleLink(text: string) {
      const modifier = IsMacos.isMacos(platform) ? { metaKey: true } : { ctrlKey: true }
      try {
        await page.waitForIdle()
        const editor = page.locator('.editor-instance')
        await expect(editor).toBeVisible()
        const linkText = editor.locator('[class*="detected-link"]', { hasText: text }).first()
        await expect(linkText).toBeVisible()
        await linkText.hover(modifier)
        const activeLink = editor.locator('.detected-link-active', { hasText: text }).first()
        await expect(activeLink).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify visible link ${text}`)
      }
    },
    async shouldHaveVisibleWhitespace(fileName?: string) {
      try {
        await page.waitForIdle()
        const baseName = fileName ? basename(fileName) : ''
        const editor = fileName ? page.locator(`.monaco-editor[data-uri$="${baseName}"]`) : page.locator('.editor-instance').first()
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const whitespace = editor.locator(
          '.view-lines .mtkw, .view-lines .mtkz, .view-overlays .mwh, .view-overlays svg path, .view-overlays svg circle',
        )
        await expect(whitespace.first()).toBeVisible({
          timeout: 5000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify visible whitespace rendering`)
      }
    },
    async shouldNotHaveBreadCrumbs() {
      try {
        await page.waitForIdle()
        const breadcrumbs = page.locator('.monaco-breadcrumbs')
        await expect(breadcrumbs).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that breadcrumbs are hidden`)
      }
    },
    async shouldNotHaveMinimap() {
      try {
        await page.waitForIdle()
        const minimap = page.locator('.minimap')
        await expect(minimap).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that minimap is hidden`)
      }
    },
    async shouldNotHaveSemanticToken(type: string) {
      try {
        await page.waitForIdle()
        const inspectWidget = page.locator('.token-inspect-widget')
        await expect(inspectWidget).toBeVisible()
        await page.waitForIdle()
        const widgetText = await inspectWidget.textContent()
        if (widgetText) {
          const hasSemanticTokenType = widgetText.toLowerCase().includes('semantic token type')
          if (hasSemanticTokenType) {
            throw new Error(`Semantic token information found but should not be present. Widget text: ${widgetText}`)
          }
        }
      } catch (error) {
        throw new VError(error, `Failed to verify semantic token ${type} is not present`)
      }
    },
    async shouldNotHaveSquigglyError() {
      try {
        const squiggle = page.locator('.squiggly-error')
        await expect(squiggle).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that editor has no squiggly error`)
      }
    },
    async shouldNotHaveVisibleWhitespace(fileName?: string) {
      try {
        await page.waitForIdle()
        const baseName = fileName ? basename(fileName) : ''
        const editor = fileName ? page.locator(`.monaco-editor[data-uri$="${baseName}"]`) : page.locator('.editor-instance').first()
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const whitespace = editor.locator(
          '.view-lines .mtkw, .view-lines .mtkz, .view-overlays .mwh, .view-overlays svg path, .view-overlays svg circle',
        )
        await expect(whitespace).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify whitespace rendering is hidden`)
      }
    },
    async showBreadCrumbs() {
      try {
        await page.waitForIdle()
        const breadcrumbs = page.locator('.monaco-breadcrumbs')
        const count = await breadcrumbs.count()
        if (count > 0) {
          return
        }
        await expect(breadcrumbs).toBeHidden()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleBreadCrumbs)
        await expect(breadcrumbs).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show breadcrumbs`)
      }
    },
    async showColorPicker() {
      try {
        await page.waitForIdle()
        const colorPicker = page.locator('.standalone-colorpicker-body')
        await expect(colorPicker).toBeHidden()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ShowOrFocusStandaloneColorPicker, { pressKeyOnce: true })
        await page.waitForIdle()
        await expect(colorPicker).toBeVisible()
        await page.waitForIdle()
        const insertButton = colorPicker.locator('.insert-button')
        await expect(insertButton).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show color picker`)
      }
    },
    async showDebugHover({ expectedTitle }: { expectedTitle: string }) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.DebugShowHover)
        const debugHover = page.locator('.debug-hover-widget')
        await expect(debugHover).toBeVisible()
        const debugHoverTitle = debugHover.locator('.title')
        await expect(debugHoverTitle).toHaveText(expectedTitle)
      } catch (error) {
        throw new VError(error, `Failed to open debug hover`)
      }
    },
    async showInlineChat() {
      try {
        const editor = page.locator('.editor')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
        const chat = page.locator('.chat-widget')
        await expect(chat).toBeHidden()
        await page.waitForIdle()
        await page.keyboard.press('Control+i')
        await page.waitForIdle()
        await expect(chat).toBeVisible()
        const chatEditor = chat.locator('.monaco-editor[data-uri^="chatSessionInput"]')
        await expect(chatEditor).toBeVisible()
        const editContext = chatEditor.locator('.native-edit-context')
        await expect(editContext).toBeVisible()
        await page.waitForIdle()
        await expect(editContext).toBeFocused()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show inline chat`)
      }
    },
    async showMinimap() {
      try {
        const minimap = page.locator('.minimap')
        await expect(minimap).toBeHidden()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleMinimap)
        await expect(minimap).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to show minimap`)
      }
    },
    async showRefactor() {
      try {
        await page.waitForIdle()
        const refactorWidget = page.locator('[aria-label="Action Widget"]')
        await expect(refactorWidget).toBeHidden()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.Refactor)
        await page.waitForIdle()
        await expect(refactorWidget).toBeVisible({
          timeout: 30_000,
        })
        await page.waitForIdle()
        await expect(refactorWidget).toHaveText(/Modify/)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show refactor action`)
      }
    },
    async showSourceAction() {
      try {
        await page.waitForIdle()
        const sourceAction = page.locator('.context-view [aria-label="Action Widget"]')
        await expect(sourceAction).toBeHidden()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.SourceAction)
        await page.waitForIdle()
        await expect(sourceAction).toBeVisible()
        await page.waitForIdle()
        await expect(sourceAction).toHaveText(/Source Action/)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show source action`)
      }
    },
    async showSourceActionEmpty() {
      try {
        await page.waitForIdle()
        const overlayMessage = page.locator('.monaco-editor-overlaymessage')
        await expect(overlayMessage).toBeHidden()
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.SourceAction)
        await page.waitForIdle()
        await expect(overlayMessage).toBeVisible()
        await expect(overlayMessage).toHaveText('No source actions available')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show empty source action`)
      }
    },
    async split(command: string, { groupCount = undefined }: { groupCount?: number | undefined }) {
      try {
        // TODO count editor groups
        // Newer VS Code versions render the integrated browser inside an .editor-instance, so don't count it twice.
        const editors = page.locator('.editor-instance, .browser-root:not(.editor-instance > .browser-root)')
        const currentCount = await editors.count()
        if (currentCount === 0 && groupCount !== 0) {
          const fallbackCommand =
            command === WellKnownCommands.ViewSplitEditorRight
              ? WellKnownCommands.NewEditorGroupRight
              : command === WellKnownCommands.ViewSplitEditorLeft
                ? WellKnownCommands.NewEditorGroupLeft
                : command === WellKnownCommands.ViewSplitEditorUp
                  ? WellKnownCommands.NewEditorGroupTop
                  : command === WellKnownCommands.ViewSplitEditorDown
                    ? WellKnownCommands.NewEditorGroupBottom
                    : ''
          if (fallbackCommand) {
            const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
            await quickPick.executeCommand(fallbackCommand)
            return
          }
          throw new Error('no open editor found')
        }
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(command)
        if (groupCount === 0) {
          // TODO maybe check that new group was created
          // ignore
        } else {
          await expect(editors).toHaveCount(currentCount + 1)
        }
      } catch (error) {
        throw new VError(error, `Failed to split editor`)
      }
    },
    async splitDown({ groupCount = undefined, splitInto = false }: { groupCount?: number; splitInto?: boolean } = {}) {
      if (splitInto) {
        return this.split(WellKnownCommands.ViewSplitEditorDownInto, { groupCount })
      }
      return this.split(WellKnownCommands.ViewSplitEditorDown, { groupCount })
    },
    async splitLeft() {
      return this.split(WellKnownCommands.ViewSplitEditorLeft, {})
    },
    async splitRight({ groupCount = undefined }: { groupCount?: number } = {}) {
      const params = groupCount === undefined ? {} : { groupCount }
      return this.split(WellKnownCommands.ViewSplitEditorRight, params)
    },
    async splitUp() {
      return this.split(WellKnownCommands.ViewSplitEditorUp, {})
    },
    async switchToTab(name: string) {
      try {
        const tab = page.locator(`[role="tab"][data-resource-name="${name}"]`)
        await expect(tab).toBeVisible()
        await tab.click()
      } catch (error) {
        throw new VError(error, `Failed to switch to tab ${name}`)
      }
    },
    async threeColumnsLayout() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ThreeColumnLayout)
        await page.waitForIdle()
        const main = page.locator('[role="main"]')
        const groups = main.locator('.editor-group-container')
        await expect(groups).toHaveCount(3)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to create three columns layout`)
      }
    },
    async toggleBreakpoint({ viaKeyBoard = false } = {}) {
      try {
        const glyphMarginWidgets = page.locator('.glyph-margin-widgets')
        await expect(glyphMarginWidgets).toBeVisible()
        const breakpoints = glyphMarginWidgets.locator('.codicon-debug-breakpoint')
        const breakpointCount = await breakpoints.count()
        const newBreakpointCount = breakpointCount === 0 ? 1 : 0
        if (viaKeyBoard) {
          await page.keyboard.press(KeyBindings.F9)
        } else {
          const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
          await quickPick.executeCommand(WellKnownCommands.ToggleBreakpoint)
        }
        await page.waitForIdle()
        await expect(breakpoints).toHaveCount(newBreakpointCount)
      } catch (error) {
        throw new VError(error, `Failed to toggle breakpoint`)
      }
    },
    async toggleScreenReaderAccessibilityMode() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ToggleScreenReaderAccessibilityMode)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to toggle screen reader accessibility mode`)
      }
    },
    async type(text: string) {
      try {
        await page.waitForIdle()
        await page.keyboard.type(text)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to type ${text}`)
      }
    },
    async typeCharacters(text: string) {
      await page.keyboard.typeCharacters(text)
    },
    async undo({ viaKeyBoard = false } = {}) {
      try {
        if (viaKeyBoard) {
          await page.waitForIdle()
          await page.keyboard.press('Ctrl+Z')
          await page.waitForIdle()
          return
        }
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.Undo)
      } catch (error) {
        throw new VError(error, `Failed to undo`)
      }
    },
    async unfold() {
      try {
        await page.waitForIdle()
        const inlineFolded = page.locator('.inline-folded')
        await expect(inlineFolded).toBeVisible()
        await page.waitForIdle()
        const collapsedIcon = page.locator('.codicon-folding-collapsed').first()
        await expect(collapsedIcon).toBeVisible()
        await page.waitForIdle()
        await page.waitForIdle()
        await collapsedIcon.click()
        await page.waitForIdle()
        await expect(inlineFolded).toBeHidden()
        await page.waitForIdle()
        await expect(collapsedIcon).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to unfold editor`)
      }
    },
    async unfoldAll() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Unfold All')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to unfold all`)
      }
    },
    async unpin() {
      try {
        const tabsContainer = page.locator('.tabs-and-actions-container')
        await expect(tabsContainer).toBeVisible()
        const activeTab = tabsContainer.locator('.tab.active')
        await expect(activeTab).toHaveClass('sticky-normal')
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.UnPinEditor)
        await page.waitForIdle()
        await expect(activeTab).notToHaveClass('sticky-normal')
      } catch (error) {
        throw new VError(error, `Failed to unpin editor`)
      }
    },
    async waitForBinaryReady() {
      // const placeholder = page.locator('.monaco-editor-pane-placeholder')
      // await expect(placeholder).toBeVisible()
      await page.waitForIdle()
      const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
      await quickPick.executeCommand(WellKnownCommands.ReopenEditorWith, {
        pressKeyOnce: true,
        stayVisible: true,
      })
      await page.waitForIdle()
      await quickPick.type('hex')
      await page.waitForIdle()
      await quickPick.select('Hex Editor') // TODO make this configurable
      await page.waitForIdle()
      const webView = WebView.create({ electronApp, expect, ideVersion, page, platform, VError })
      await webView.shouldBeVisible2({
        extensionId: `ms-vscode.hexeditor`,
        hasLineOfCodeCounter: false,
      })
    },
    async waitForImageReady() {
      // Newer VS Code versions render images in a core editor instead of the media-preview webview.
      const imagePreviewOrWebView = page.locator('.image-preview-editor, .webview')
      await expect(imagePreviewOrWebView.first()).toBeVisible()
      await page.waitForIdle()
      const imagePreview = page.locator('.image-preview-editor')
      if ((await imagePreview.count()) > 0) {
        const img = imagePreview.locator('.image-viewer img')
        await expect(img).toBeVisible()
        await page.waitForIdle()
        return
      }
      const webView = WebView.create({ electronApp, expect, ideVersion, page, platform, VError })
      const subFrame = await webView.shouldBeVisible2({
        extensionId: `vscode.media-preview`,
        hasLineOfCodeCounter: false,
      })
      await subFrame.waitForIdle()
      const img = subFrame.locator('img')
      await expect(img).toBeVisible()
      await subFrame.waitForIdle()
    },
    async waitForNewWindow(windowIdsBefore: readonly number[], electron: ReturnType<typeof Electron.create>) {
      let windowIdsAfter = windowIdsBefore
      const maxDelay = 5000 // 5 seconds max wait time
      const startTime = performance.now()
      while (windowIdsAfter.length <= windowIdsBefore.length) {
        if (performance.now() - startTime > maxDelay) {
          throw new Error(`New window did not appear within ${maxDelay}ms`)
        }
        await new Promise((resolve) => setTimeout(resolve, 100))
        const ids = await electron.getWindowIds()
        windowIdsAfter = Array.isArray(ids) ? ids : []
      }

      // Find the new window ID by comparing the lists
      const newWindowId = windowIdsAfter.find((id: number) => !windowIdsBefore.includes(id))
      if (newWindowId === undefined) {
        throw new Error(`Could not identify the new window ID`)
      }
      return newWindowId
    },
    async waitForNoteBookReady() {
      await page.waitForIdle()
      const notebookEditor = page.locator('.notebook-editor')
      const list = notebookEditor.locator('.monaco-list')
      await expect(list).toBeVisible()
      await page.waitForIdle()
      await list.focus()
      await page.waitForIdle()
      await expect(list).toBeFocused()
      await page.waitForIdle()
    },
    async waitforTextFileReady(fileName: string) {
      await page.waitForIdle()
      const baseName = basename(fileName)
      const editor = page.locator(`.editor-instance[aria-label^="${baseName}"]`)
      await expect(editor).toBeVisible()
      await page.waitForIdle()

      await expect(editor).toBeFocused({ descendantSelector: ':is(.native-edit-context, .inputarea)' })
      await page.waitForIdle()
    },
    async waitForVideoReady(hasError: boolean) {
      const webView = WebView.create({ electronApp, expect, ideVersion, page, platform, VError })
      // Videos used to open in the vscode.media-preview extension's webview.
      // Newer versions show them in a core webview without an extension id.
      const subFrame = await webView.shouldBeVisible2({
        extensionId: `vscode.media-preview`,
        hasLineOfCodeCounter: false,
        url: /extensionId=(vscode\.media-preview)?&/,
      })
      await subFrame.waitForIdle()
      if (hasError) {
        // The extension showed `.loading-error`, the core preview shows `.load-error`.
        const error = subFrame.locator(':is(.loading-error, .load-error)')
        await expect(error).toBeVisible()
      } else {
        const video = subFrame.locator('video')
        await expect(video).toBeVisible()
      }
      await subFrame.waitForIdle()
    },
    async waitForWarning() {
      const pane = page.locator('.monaco-editor-pane-placeholder')
      await expect(pane).toBeVisible()
      const warningIcon = pane.locator('.codicon.codicon-warning')
      await expect(warningIcon).toBeVisible()
    },
    async showParameterHints() {
      try {
        const widget = page.locator('.parameter-hints-widget.visible')
        await expect(widget).toBeHidden()
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Trigger Parameter Hints')
        await expect(widget).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show parameter hints`)
      }
    },
    async hideParameterHints() {
      try {
        const widget = page.locator('.parameter-hints-widget.visible')
        await expect(widget).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(widget).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide parameter hints`)
      }
    },
    async showConditionalBreakpointWidget() {
      try {
        const widget = page.locator('.breakpoint-widget')
        await expect(widget).toBeHidden()
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'Debug: Add Conditional Breakpoint...',
        )
        await expect(widget).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show conditional breakpoint widget`)
      }
    },
    async hideConditionalBreakpointWidget() {
      try {
        const widget = page.locator('.breakpoint-widget')
        await expect(widget).toBeVisible()
        await pressEscapeUntilHidden(widget)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide conditional breakpoint widget`)
      }
    },
    async showNextProblem(message: string) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'Go to Next Problem (Error, Warning, Info)',
        )
        const widget = page.locator('.marker-widget')
        await expect(widget).toBeVisible()
        await expect(widget.locator('.descriptioncontainer')).toHaveText(new RegExp(message))
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show next problem`)
      }
    },
    async hideNextProblem() {
      try {
        const widget = page.locator('.marker-widget')
        await expect(widget).toBeVisible()
        await pressEscapeUntilHidden(widget)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide next problem`)
      }
    },
    async peekReferences({ itemCount }: { itemCount: number }) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Peek References')
        const widget = page.locator('.peekview-widget')
        await expect(widget).toBeVisible()
        await expect(widget.locator('.ref-tree .monaco-list-row')).toHaveCount(itemCount)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to peek references`)
      }
    },
    async setGroupLocked(locked: boolean) {
      try {
        const lockedGroup = page.locator('.editor-group-container.locked')
        await expect(lockedGroup).toHaveCount(locked ? 0 : 1)
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('View: Toggle Editor Group Lock')
        await expect(lockedGroup).toHaveCount(locked ? 1 : 0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set editor group locked to ${locked}`)
      }
    },
    async setSplitInGroup(split: boolean) {
      try {
        const sideBySide = page.locator('.editor-group-container .side-by-side-editor')
        await expect(sideBySide).toHaveCount(split ? 0 : 1)
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'View: Toggle Split Editor in Group',
        )
        await expect(sideBySide).toHaveCount(split ? 1 : 0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set split in group to ${split}`)
      }
    },
    async setSelectionAnchor() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Set Selection Anchor')
        await expect(page.locator('.selection-anchor')).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to set selection anchor`)
      }
    },
    async selectFromAnchorToCursor() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Select from Anchor to Cursor')
        await expect(page.locator('.selection-anchor')).toHaveCount(0)
        await expect(page.locator('.selected-text').first()).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to select from anchor to cursor`)
      }
    },
    async setWordWrap(enabled: boolean) {
      try {
        const secondLine = page.locator('.part.editor .view-lines .view-line').nth(1)
        if (enabled) {
          await expect(secondLine).toBeHidden()
        } else {
          await expect(secondLine).toBeVisible()
        }
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('View: Toggle Word Wrap')
        if (enabled) {
          await expect(secondLine).toBeVisible()
        } else {
          await expect(secondLine).toBeHidden()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set word wrap to ${enabled}`)
      }
    },
    async selectAllOccurrences(count: number) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'Select All Occurrences of Find Match',
        )
        await expect(page.locator('#status\\.editor\\.selection .statusbar-item-label')).toHaveText(new RegExp(`^${count} selections`))
      } catch (error) {
        throw new VError(error, `Failed to select all occurrences`)
      }
    },
    async shouldHaveActiveTab(name: string) {
      try {
        await expect(page.locator('.tab.active').first()).toHaveAttribute('data-resource-name', name)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that tab ${name} is active`)
      }
    },
    async setTabsMode(mode: 'single' | 'multiple') {
      try {
        const command = mode === 'single' ? 'View: Show Single Editor Tab' : 'View: Show Multiple Editor Tabs'
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(command)
        // Single tab mode has no class of its own.
        await expect(page.locator('.part.editor.editor-tabs-multiple')).toHaveCount(mode === 'multiple' ? 1 : 0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set editor tabs mode ${mode}`)
      }
    },
    async openDiff(command: string, tabName: RegExp) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(command)
        await expect(page.locator('.tab.active .label-name')).toHaveText(tabName)
        await expect(page.locator('.monaco-diff-editor .editor.modified')).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open diff with command "${command}"`)
      }
    },
    async openViaCommand(command: string, tabName: string) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(command)
        await expect(page.locator('.tab.active .label-name')).toHaveText(tabName)
        await expect(page.locator('.part.editor .editor-instance').first()).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open editor with command "${command}"`)
      }
    },
    async showDebugHoverWithMouse({ expectedValue, nth = 0, variable }: { expectedValue: string; nth?: number; variable: string }) {
      try {
        const token = page.locator('.editor-instance .view-line [class^="mtk"]', { hasText: variable }).nth(nth)
        await expect(token).toBeVisible()
        await token.hover()
        const value = page.locator('.debug-hover-widget .value')
        await expect(value).toBeVisible()
        await expect(value).toHaveText(expectedValue)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show debug hover for ${variable}`)
      }
    },
  }
}
