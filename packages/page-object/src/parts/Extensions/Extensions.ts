import { cp, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as Editor from '../Editor/Editor.ts'
import * as ExtensionDetailView from '../ExtensionsDetailView/ExtensionsDetailView.ts'
import * as IsMacos from '../IsMacos/IsMacos.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as Root from '../Root/Root.ts'
import * as SideBar from '../SideBar/SideBar.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

const getSelectAll = (platform: string): string => {
  return IsMacos.isMacos(platform) ? 'Meta+A' : 'Control+A'
}

const space = ' '
const nonBreakingSpace = String.fromCharCode(160)
const extensionListScrollSelector = '.extensions-viewlet .monaco-list .monaco-scrollable-element'
const extensionNameSelector = '.extension-list-item .name'

import type { CreateParams } from '../CreateParams/CreateParams.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError, extensionsPath }: CreateParams) => {
  const getExtensionListScrollMetrics = async () => {
    return page.evaluate({
      expression: `(() => {
  return Array.from(document.querySelectorAll('${extensionListScrollSelector}'))
    .filter((element) => element.querySelector('${extensionNameSelector}'))
    .map((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      scrollTop: element.scrollTop,
    }))
})()`,
      returnByValue: true,
    })
  }

  const getScrollPositions = (clientHeight: number, scrollHeight: number): readonly number[] => {
    const maximumScrollTop = Math.max(scrollHeight - clientHeight, 0)
    const stepSize = Math.max(clientHeight - 40, 200)
    const positions = new Set<number>([0, maximumScrollTop])
    for (let scrollTop = 0; scrollTop <= maximumScrollTop; scrollTop += stepSize) {
      positions.add(scrollTop)
    }
    return [...positions]
  }

  const setExtensionListScrollTop = async (index: number, scrollTop: number): Promise<void> => {
    await page.evaluate({
      expression: `((index, scrollTop) => {
  const elements = Array.from(document.querySelectorAll('${extensionListScrollSelector}'))
    .filter((element) => element.querySelector('${extensionNameSelector}'))
  const element = elements[index]
  if (!element) {
    throw new Error('Extension list scroll container not found')
  }
  element.scrollTo({ top: scrollTop })
  element.scrollTop = scrollTop
})(${JSON.stringify(index)}, ${JSON.stringify(scrollTop)})`,
    })
    await page.waitForIdle()
  }

  return {
    async add({ expectedName, path }: { path: string; expectedName: string }) {
      try {
        // TODO maybe use the install extension from path command
        await page.waitForIdle()
        // TODO could create symlink also
        const absolutePath = join(Root.root, path)
        const base = basename(absolutePath)
        const destination = join(extensionsPath ?? join(Root.root, '.vscode-extensions'), base)
        await cp(absolutePath, destination, { force: true, recursive: true })
        await page.waitForIdle()
        await this.show()
        await page.waitForIdle()
        await this.search(`@installed ${expectedName}`)
        await page.waitForIdle()
        const firstExtension = page.locator('.extension-list-item').first()
        await expect(firstExtension).toBeVisible()
        const nameLocator = firstExtension.locator('.name')
        await expect(nameLocator).toBeVisible()
        await expect(nameLocator).toHaveText(expectedName)
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RestartExtensions)
        await page.waitForIdle()
        await page.waitForIdle()
        await this.hide()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to add extension`)
      }
    },
    async addIfMissing({ expectedName, path }: { path: string; expectedName: string }) {
      // an extension that was installed before the start is loaded already. Restarting the extension host
      // is not only unnecessary then, the new extension host can also end up with a different debug port
      const source = join(Root.root, path)
      const installed = join(extensionsPath ?? join(Root.root, '.vscode-extensions'), basename(source))
      const read = async (folder: string): Promise<string> => {
        const files = await Promise.all(['package.json', 'extension.js'].map((file) => readFile(join(folder, file), 'utf8')))
        return files.join('\n')
      }
      const isInstalled = (await read(source)) === (await read(installed).catch(() => ''))
      if (!isInstalled) {
        await this.add({ expectedName, path })
      }
    },
    async clear() {
      try {
        await page.waitForIdle()
        const clearButton = page.locator('[aria-label="Clear Extensions Search Results"]')
        await expect(clearButton).toBeVisible()
        await page.waitForIdle()
        await clearButton.click()
        await page.waitForIdle()
        await this.shouldHaveValue('')
      } catch (error) {
        throw new VError(error, `Failed to clear`)
      }
    },
    async closeSuggest() {
      try {
        // TODO scope selector to extensions view
        const suggestions = page.locator('[aria-label="Suggest"]')
        await expect(suggestions).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(suggestions).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to close extensions suggestions`)
      }
    },
    async disable({ id }: { id: string }) {
      try {
        if (!/^[a-z0-9.-]+$/i.test(id)) {
          throw new Error(`id contains invalid characters`)
        }
        const editor = Editor.create({ electronApp, expect, ideVersion, page, platform, VError })
        await editor.closeAll()
        await this.show()
        await this.search(id)
        const extensionRow = page.locator(`.monaco-list-row[data-extension-id*="${id}"]`).first()
        await expect(extensionRow).toBeVisible({ timeout: 15_000 })
        await extensionRow.click()
        const extensionEditor = page.locator('.extension-editor')
        await expect(extensionEditor).toBeVisible()
        const extensionDetailView = ExtensionDetailView.create({ electronApp, expect, ideVersion, page, platform, VError })
        const didDisable = await extensionDetailView.disableExtension()
        if (didDisable) {
          const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
          await quickPick.executeCommand(WellKnownCommands.RestartExtensions)
        }
        const sideBar = SideBar.create({ electronApp, expect, ideVersion, page, platform, VError })
        await sideBar.hide()
        await editor.closeAll()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to disable ${id}`)
      }
    },
    first: {
      async click() {
        // TODO select by data index
        const firstExtension = page.locator('.extension-list-item').first()
        await expect(firstExtension).toBeVisible()
        const nameLocator = firstExtension.locator('.name')
        const name = await nameLocator.textContent()
        await expect(nameLocator).toHaveText(name)
        await firstExtension.click()
        const extensionEditor = page.locator('.extension-editor')
        await expect(extensionEditor).toBeVisible()
        const heading = extensionEditor.locator('.name').first()
        await expect(heading).toHaveText(name)
        await page.waitForIdle()
      },
      async openContextMenu() {
        try {
          await page.waitForIdle()
          const firstExtension = page.locator('.extension-list-item').first()
          await expect(firstExtension).toBeVisible()
          await page.waitForIdle()
          const nameLocator = firstExtension.locator('.name')
          const name = await nameLocator.textContent()
          await page.waitForIdle()
          await expect(nameLocator).toHaveText(name)
          await page.waitForIdle()
          const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
          await contextMenu.open(firstExtension)
        } catch (error) {
          throw new VError(error, `Failed to open context menu`)
        }
      },
      async shouldBe(name: string) {
        await page.waitForIdle()
        const firstExtension = page.locator('.extension-list-item').first()
        await expect(firstExtension).toBeVisible({
          timeout: 15_000,
        })
        await page.waitForIdle()
        const nameLocator = firstExtension.locator('.name')
        await expect(nameLocator).toBeVisible()
        await page.waitForIdle()
        await expect(nameLocator).toHaveText(name)
        await page.waitForIdle()
      },
      async shouldHaveActivationTime() {
        await page.waitForIdle()
        const firstExtension = page.locator('.extension-list-item').first()
        await expect(firstExtension).toBeVisible()
        await page.waitForIdle()
        const nameLocator = firstExtension.locator('.name')
        const name = await nameLocator.textContent()
        await expect(nameLocator).toHaveText(name)
        await page.waitForIdle()
        const status = firstExtension.locator('.activation-status')
        await expect(status).toBeVisible()
        await page.waitForIdle()
        const time = firstExtension.locator('.activationTime')
        await expect(time).toBeVisible()
        await page.waitForIdle()
      },
    },
    async hide() {
      try {
        const extensionsView = page.locator(`.extensions-viewlet`)
        await expect(extensionsView).toBeVisible()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.TogglePrimarySideBarVisibility)
        await expect(extensionsView).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide extensions view`)
      }
    },
    async getResultNames(): Promise<readonly string[]> {
      try {
        const names = new Set<string>()
        const metrics = await getExtensionListScrollMetrics()
        for (let index = 0; index < metrics.length; index++) {
          const { clientHeight, scrollHeight } = metrics[index]
          for (const scrollTop of getScrollPositions(clientHeight, scrollHeight)) {
            await setExtensionListScrollTop(index, scrollTop)
            const visibleNames = await page.evaluate({
              expression: `(() => {
  return Array.from(document.querySelectorAll('${extensionNameSelector}'))
    .map((element) => element.textContent?.trim())
    .filter(Boolean)
})()`,
              returnByValue: true,
            })
            for (const name of visibleNames) {
              names.add(name)
            }
          }
          await setExtensionListScrollTop(index, 0)
        }
        if (names.size === 0) {
          throw new Error('No extension results found')
        }
        return [...names]
      } catch (error) {
        throw new VError(error, `Failed to get extension result names`)
      }
    },
    async install({ id, name }: { id: string; name: string }) {
      try {
        if (id.includes(' ')) {
          throw new Error(`id cannot contain spaces`)
        }
        const editor = Editor.create({ electronApp, expect, ideVersion, page, platform, VError })
        await editor.closeAll()
        await this.show()
        await this.search(`@id:${id}`)
        await this.first.shouldBe(name)
        await this.first.click()
        const extensionDetailView = ExtensionDetailView.create({ electronApp, expect, ideVersion, page, platform, VError })
        await extensionDetailView.installExtension()
        const sideBar = SideBar.create({ electronApp, expect, ideVersion, page, platform, VError })
        await sideBar.hide()
        await editor.closeAll()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to install ${id}`)
      }
    },
    async moveScrollBar(y: number, expectedScrollBarTop: number) {
      try {
        await page.waitForIdle()
        const extensions = page.locator(`[aria-label="Extensions"]`).first()
        const scrollbar = extensions.locator('.scrollbar.vertical').first()
        await page.waitForIdle()
        await scrollbar.hover()
        await page.waitForIdle()
        const scrollBarVisible = extensions.locator('.scrollbar.visible.scrollbar.vertical')
        await expect(scrollBarVisible).toBeVisible()
        await page.waitForIdle()
        await page.waitForIdle()
        await page.waitForIdle()
        const scrollbarSlider = scrollbar.locator('.slider')
        await expect(scrollbarSlider).toBeVisible()
        await page.waitForIdle()
        const elementBox1 = await scrollbarSlider.boundingBox()
        if (!elementBox1) {
          throw new Error('Unable to find bounding box on element')
        }

        const elementCenterX = elementBox1.x + elementBox1.width / 2
        const elementCenterY = elementBox1.y + elementBox1.height / 2

        const xOffset = 0
        const yOffset = y

        await page.waitForIdle()
        await scrollbarSlider.hover()
        await page.waitForIdle()
        await page.mouse.move(elementCenterX, elementCenterY)
        await page.waitForIdle()
        await page.mouse.down()
        await page.waitForIdle()

        await expect(scrollbarSlider).toHaveClass('slider active')
        await page.waitForIdle()
        await page.mouse.move(elementCenterX + xOffset, elementCenterY + yOffset)
        await page.waitForIdle()
        await page.mouse.up()
        await page.waitForIdle()
        await expect(scrollbarSlider).toHaveCss('top', `${expectedScrollBarTop}px`)
        await page.waitForIdle()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll down`)
      }
    },
    async open({ id, name }: { id: string; name: string }) {
      try {
        await this.show()
        await this.search(`@id:${id}`)
        await this.first.shouldBe(name)
        await this.first.click()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.TogglePrimarySideBarVisibility)
      } catch (error) {
        throw new VError(error, `Failed to clear`)
      }
    },
    async openResult(name: string): Promise<void> {
      try {
        const metrics = await getExtensionListScrollMetrics()
        for (let index = 0; index < metrics.length; index++) {
          const { clientHeight, scrollHeight } = metrics[index]
          for (const scrollTop of getScrollPositions(clientHeight, scrollHeight)) {
            await setExtensionListScrollTop(index, scrollTop)
            const extensionItems = page.locator('.extension-list-item')
            const count = await extensionItems.count()
            for (let itemIndex = 0; itemIndex < count; itemIndex++) {
              const extensionItem = extensionItems.nth(itemIndex)
              const actualName = await extensionItem.locator('.name').textContent()
              if (actualName?.trim() === name) {
                await extensionItem.click()
                await page.waitForIdle()
                return
              }
            }
          }
        }
        throw new Error(`Extension result not found: ${name}`)
      } catch (error) {
        throw new VError(error, `Failed to open extension result ${name}`)
      }
    },
    async openSuggest() {
      try {
        await page.waitForIdle()
        const extensionsView = page.locator('.extensions-viewlet')
        const extensionsInput = extensionsView.locator('.native-edit-context')
        await expect(extensionsInput).toBeVisible()
        await page.waitForIdle()
        await expect(extensionsInput).toBeFocused()
        await page.waitForIdle()
        const suggestions = page.locator('[aria-label="Suggest"]')
        // for (let i = 0; i < 5; i++) {
        //   await page.waitForIdle()
        //   const count = await suggestions.count()
        //   if (count > 0) {
        //     break
        //   }
        await extensionsInput.press('Control+Space')
        // }
        await page.waitForIdle()
        // TODO scope selector to extensions view
        await expect(suggestions).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to open extensions suggestions`)
      }
    },
    async restart() {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RestartExtensions)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to restart extensions`)
      }
    },
    async scrollDown() {
      try {
        return this.moveScrollBar(200, 200)
      } catch (error) {
        throw new VError(error, `Failed to scroll down`)
      }
    },
    async scrollUp() {
      try {
        return this.moveScrollBar(-200, 0)
      } catch (error) {
        throw new VError(error, `Failed to scroll up`)
      }
    },
    async search(value: string) {
      try {
        await page.waitForIdle()
        const extensionsView = page.locator(`.extensions-viewlet`)
        await expect(extensionsView).toBeVisible()
        await page.waitForIdle()
        if (ideVersion && ideVersion.minor <= 100) {
          const extensionsInput = extensionsView.locator('.inputarea')
          await expect(extensionsInput).toBeFocused()
          await page.waitForIdle()
          await extensionsInput.setValue('')
          await page.waitForIdle()
        } else {
          const extensionsInput = extensionsView.locator('.native-edit-context')
          await expect(extensionsInput).toBeFocused()
          await page.waitForIdle()
          await extensionsInput.setValue('')
          await page.waitForIdle()
        }
        const lines = extensionsView.locator('.monaco-editor .view-lines')
        await page.keyboard.press(getSelectAll(platform))
        await page.waitForIdle()
        await page.keyboard.press('Backspace')
        await page.waitForIdle()
        await expect(lines).toHaveText('', {
          timeout: 3000,
        })
        await page.waitForIdle()
        if (ideVersion && ideVersion.minor <= 100) {
          const extensionsInput = extensionsView.locator('.inputarea')
          await extensionsInput.type(value)
        } else {
          const extensionsInput = extensionsView.locator('.native-edit-context')
          await extensionsInput.type(value)
        }
        await this.waitForProgressToBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to search for ${value}`)
      }
    },
    second: {
      async click() {
        const secondExtension = page.locator('.extension-list-item').nth(1)
        await expect(secondExtension).toBeVisible()
        const nameLocator = secondExtension.locator('.name')
        const name = await nameLocator.textContent()
        await expect(nameLocator).toHaveText(name)
        await secondExtension.click()
        const extensionEditor = page.locator('.active .extension-editor')
        await expect(extensionEditor).toBeVisible()
        const heading = extensionEditor.locator('.name').first()
        await expect(heading).toHaveText(name)
        await page.waitForIdle()
      },
    },
    async selectMcpItem({ name }: { name: string }) {
      try {
        const list = page.locator('.monaco-list[aria-label="MCP Servers"]')
        await expect(list).toBeVisible()
        const item = list.locator(`[aria-label="${name}"]`)
        await expect(item).toBeVisible()
        await item.click()
        const editor = page.locator('.part.editor')
        await expect(editor).toBeVisible()
        const tab = page.locator('.tab[aria-label="MCP Server: my-advanced-mcp-server"]')
        await expect(tab).toBeVisible()
        const mcpEditor = page.locator('.extension-editor.mcp-server-editor')
        await expect(mcpEditor).toBeVisible()
        const configuration = mcpEditor.locator('.configuration')
        await expect(configuration).toBeVisible()
        const firstItem = configuration.locator('.config-section').nth(0)
        const firstItemLabel = firstItem.locator('.config-label')
        const firstItemValue = firstItem.locator('.config-value')
        await expect(firstItemLabel).toHaveText('Name:')
        await expect(firstItemValue).toHaveText('my-advanced-mcp-server')
        const secondItem = configuration.locator('.config-section').nth(1)
        const secondItemLabel = secondItem.locator('.config-label')
        const secondItemValue = secondItem.locator('.config-value')
        await expect(secondItemLabel).toHaveText('Type:')
        await expect(secondItemValue).toHaveText('http')
      } catch (error) {
        throw new VError(error, `Failed select item ${name}`)
      }
    },
    async shouldHaveMcpItem({ name }: { name: string }) {
      try {
        const paneHeader = page.locator('[aria-label="MCP Servers - Installed Section"]')
        await expect(paneHeader).toBeVisible()
        const list = page.locator('.monaco-list[aria-label="MCP Servers"]')
        await expect(list).toBeVisible()
        const item = list.locator(`[aria-label="${name}"]`)
        await expect(item).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that mcp item is visible ${name}`)
      }
    },
    async shouldHaveMcpWelcomeHeading(expectedText: string | RegExp) {
      try {
        // newer VS Code versions replaced the MCP welcome with a "MCP Servers have moved" notice
        const mcpWelcomeTitle = page.locator(':is(.mcp-welcome-title, .customizations-marketplace-welcome-title)')
        await expect(mcpWelcomeTitle).toBeVisible()
        await expect(mcpWelcomeTitle).toHaveText(expectedText)
      } catch (error) {
        throw new VError(error, `Failed to check mcp welcome heading`)
      }
    },
    async shouldHaveTitle(expectedTtitle: string) {
      try {
        const title = page.locator('.sidebar .title-label h2')
        await expect(title).toBeVisible()
        await expect(title).toHaveText(expectedTtitle)
      } catch (error) {
        throw new VError(error, `Failed to check extensions title`)
      }
    },
    async shouldHaveValue(value: string) {
      try {
        const extensionsView = page.locator(`.extensions-viewlet`)
        await expect(extensionsView).toBeVisible()
        const extensionsInputElement = page.locator('.extensions-search-container .view-lines')
        const actualText = value.replaceAll(space, nonBreakingSpace)
        await expect(extensionsInputElement).toHaveText(actualText)
      } catch (error) {
        throw new VError(error, `Failed to verify that extension input has value ${value}`)
      }
    },
    async show() {
      try {
        await page.waitForIdle()
        const searchItem = page.locator(`.action-item:has([aria-label^="Extensions"])`)
        const selected = await searchItem.getAttribute('aria-selected')
        if (selected !== 'true') {
          const quickPick = QuickPick.create({
            electronApp,
            expect,
            ideVersion,
            page,
            platform,
            VError,
          })
          await quickPick.executeCommand(WellKnownCommands.ShowExtensions)
          const extensionsView = page.locator(`.extensions-viewlet`)
          await expect(extensionsView).toBeVisible()
          await page.waitForIdle()
        }
        const extensionsView = page.locator(`.extensions-viewlet`)
        const suggestContainer = page.locator(`.suggest-input-container`)
        if (ideVersion && ideVersion.minor <= 100) {
          const extensionsInput = extensionsView.locator('.inputarea')
          const className = await suggestContainer.getAttribute('class')
          if (!className.includes('synthetic-focus')) {
            await suggestContainer.click()
            await expect(extensionsInput).toBeVisible()
            await extensionsInput.click()
          }
          await extensionsInput.focus()
          await expect(suggestContainer).toHaveClass('synthetic-focus')
          await expect(extensionsInput).toBeFocused()
          await page.waitForIdle()
        } else {
          const extensionsInput = extensionsView.locator('.native-edit-context')
          const className = await suggestContainer.getAttribute('class')
          if (!className.includes('synthetic-focus')) {
            await suggestContainer.click()
            await page.waitForIdle()
            await expect(extensionsInput).toBeVisible()
            await page.waitForIdle()
            await extensionsInput.click()
            await page.waitForIdle()
          }
          await extensionsInput.focus()
          await page.waitForIdle()
          await expect(suggestContainer).toHaveClass('synthetic-focus')
          await expect(extensionsInput).toBeFocused()
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to show extensions view`)
      }
    },
    async waitForProgressToBeHidden({ timeout = 30_000 }: { timeout?: number } = {}) {
      try {
        await page.waitForIdle()
        const progress = page.locator('.sidebar .monaco-progress-container')
        await expect(progress).toBeHidden({ timeout })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide progress`)
      }
    },
  }
}
