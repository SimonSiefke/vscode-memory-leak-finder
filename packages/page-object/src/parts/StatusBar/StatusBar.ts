import type { CreateParams } from '../CreateParams/CreateParams.ts'

export const create = ({ expect, page, VError }: CreateParams) => {
  return {
    async click(label: string) {
      try {
        const item = page.locator(`[aria-label="${label}"]`).first()
        await item.click()
      } catch (error) {
        throw new VError(error, `Failed to click status bar item ${label}`)
      }
    },
    async clickLanguageStatusLink(label: string) {
      try {
        await page.waitForIdle()
        const item = page.locator(`${this.getSelector('status.languageStatus')} .statusbar-item-label`)
        await expect(item).toBeVisible()
        await item.click()
        const link = page.locator('.hover-language-status a.monaco-link', { hasText: label })
        await expect(link).toBeVisible()
        await page.waitForIdle()
        await link.click()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to click language status link "${label}"`)
      }
    },
    getSelector(id: string) {
      const selector = `#${id.replaceAll('.', '\\.')}`
      return selector
    },
    async hideItem(id: string) {
      try {
        await page.waitForIdle()
        const selector = this.getSelector(id)
        const item = page.locator(selector).first()
        await expect(item).toBeVisible()
        await item.click({
          button: 'right',
        })
        await page.waitForIdle()
        const contextMenu = page.locator('.context-view.monaco-menu-container .actions-container')
        await expect(contextMenu).toBeVisible()
        await page.waitForIdle()
        await expect(contextMenu).toBeFocused()
        await page.waitForIdle()
        const contextMenuItem = contextMenu
          .locator('.action-item', {
            hasText: "Hide 'Problems'",
          })
          .first()
        await expect(contextMenuItem).toBeVisible()
        await page.waitForIdle()
        // the menu ignores clicks while it is still opening, so retry until it closes
        await contextMenuItem.clickExponential({
          waitForHidden: contextMenu,
        })
        await page.waitForIdle()
        await expect(contextMenu).toBeHidden({ timeout: 10_000 })
        await expect(item).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide status bar item "${id}"`)
      }
    },
    item(id: string) {
      const selector = this.getSelector(id)
      const item = page.locator(selector).first()
      return {
        async click() {
          try {
            // The command runs from the label link, not from the outer item.
            const label = item.locator('.statusbar-item-label')
            await expect(label).toBeVisible()
            await label.click()
            await page.waitForIdle()
          } catch (error) {
            throw new VError(error, `Failed to click status bar item "${id}"`)
          }
        },
        async shouldHaveText(text: string, { timeout }: { timeout?: number } = {}) {
          try {
            await expect(item).toBeVisible({ timeout })
            await expect(item).toHaveText(text, { timeout })
          } catch (error) {
            throw new VError(error, `Failed to verify that status bar item "${id}" has text "${text}"`)
          }
        },
      }
    },
    async selectItem(id: string) {
      try {
        const selector = this.getSelector(id)
        const item = page.locator(selector).first()
        await expect(item).toBeVisible()
        await item.click()
      } catch (error) {
        throw new VError(error, `Failed to select status bar item`)
      }
    },
    async shouldBeHidden() {
      try {
        const statusBar = page.locator('.part.statusbar')
        await expect(statusBar).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that status bar is hidden`)
      }
    },
    async shouldBeVisible() {
      try {
        const statusBar = page.locator('.part.statusbar')
        await expect(statusBar).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that status bar is visible`)
      }
    },
    async showItem(id: string) {
      try {
        await page.waitForIdle()
        const selector = this.getSelector(id)
        const item = page.locator(selector).first()
        await expect(item).toBeHidden()
        const statusBar = page.locator('.part.statusbar')
        await statusBar.click({
          button: 'right',
        })
        const contextMenu = page.locator('.context-view.monaco-menu-container .actions-container')
        await expect(contextMenu).toBeVisible()
        await page.waitForIdle()
        await expect(contextMenu).toBeFocused()
        const contextMenuItem = contextMenu
          .locator('.action-item', {
            hasText: 'Problems',
          })
          .first()
        await page.waitForIdle()
        // the menu ignores clicks while it is still opening, so retry until it closes
        await contextMenuItem.clickExponential({
          waitForHidden: contextMenu,
        })
        await expect(contextMenu).toBeHidden()
        await expect(item).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to show status bar item`)
      }
    },
    async shouldHaveItem(id: string, visible: boolean, { timeout }: { timeout?: number } = {}) {
      try {
        const item = page.locator(this.getSelector(id))
        if (visible) {
          await expect(item).toBeVisible({ timeout })
        } else {
          await expect(item).toBeHidden({ timeout })
        }
      } catch (error) {
        throw new VError(error, `Expected status bar item "${id}" visible to be ${visible}`)
      }
    },
  }
}
