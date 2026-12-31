import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as IsMacos from '../IsMacos/IsMacos.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async hide() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(
          ideVersion.major === 1 && ideVersion.minor < 85
            ? WellKnownCommands.ToggleActivityBarVisibility
            : WellKnownCommands.HideActivityBar,
        )
        await expect(activityBar).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide activity bar`)
      }
    },
    async hideTooltip() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Explorer'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        await activityBarItem.hover()
        const tooltip = page.locator('[role="tooltip"]')
        await expect(tooltip).toBeVisible()
        await tooltip.focus()
        await expect(tooltip).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(tooltip).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to hide tooltip`)
      }
    },
    async moveExplorerToPanel() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Explorer'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.open(activityBarItem)
        await contextMenu.openSubMenu('Move To', false)
        await contextMenu.select('Panel', false)
      } catch (error) {
        throw new VError(error, `Failed to move explorer to panel`)
      }
    },
    async moveExtensionsToPanel() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Extensions'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.open(activityBarItem)
        await contextMenu.openSubMenu('Move To', false)
        await contextMenu.select('Panel', false)
      } catch (error) {
        throw new VError(error, `Failed to move extensions to panel`)
      }
    },
    async moveRunAndDebugToPanel() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Run and Debug'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.open(activityBarItem)
        await contextMenu.openSubMenu('Move To', false)
        await contextMenu.select('Panel', false)
      } catch (error) {
        throw new VError(error, `Failed to move run and debug to panel`)
      }
    },
    async moveSearchToPanel() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Search'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await page.waitForIdle()
        const maxTries = 3
        for (let i = 0; i < maxTries; i++) {
          try {
            await contextMenu.open(activityBarItem)
            await contextMenu.openSubMenu('Move To', false)
            await contextMenu.select('Panel', false)
            await expect(page.locator('.part.panel .search-view')).toBeVisible()
            break
          } catch (error) {
            // the click on the submenu item is sometimes ignored, or the menu closes when the search view takes the focus
            if (i === maxTries - 1) {
              throw error
            }
            await page.keyboard.press('Escape')
            await page.waitForIdle()
          }
        }
      } catch (error) {
        throw new VError(error, `Failed to move search to panel`)
      }
    },
    async moveSourceControlToPanel() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Source Control'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        const contextMenu = ContextMenu.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await contextMenu.open(activityBarItem)
        await contextMenu.openSubMenu('Move To', false)
        await contextMenu.select('Panel', false)
      } catch (error) {
        throw new VError(error, `Failed to move source control to panel`)
      }
    },
    async resetViewLocations() {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand('View: Reset View Locations')
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Explorer'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        await expect(activityBarItem).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to reset view locations`)
      }
    },
    async shouldBeHidden() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that activity bar is hidden`)
      }
    },
    async shouldBeVisible() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that activity bar is visible`)
      }
    },
    async show() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeHidden()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(
          ideVersion.major === 1 && ideVersion.minor < 85
            ? WellKnownCommands.ToggleActivityBarVisibility
            : WellKnownCommands.FocusActivityBar,
        )
        await expect(activityBar).toBeVisible({ timeout: 10_000 })
      } catch (error) {
        throw new VError(error, `Failed to show activity bar`)
      }
    },
    showExplorer() {
      return this.showView({ ariaLabel: 'Explorer' })
    },
    showExtensions() {
      return this.showView({
        ariaLabel: 'Extensions',
      })
    },
    showRunAndDebug() {
      return this.showView({
        ariaLabel: 'Run and Debug',
        titleLabel: /Run and Debug/,
      })
    },
    showSearch() {
      return this.showView({
        ariaLabel: 'Search',
      })
    },
    showSourceControl() {
      return this.showView({
        ariaLabel: 'Source Control',
      })
    },
    async shouldHaveItem(name: string, visible: boolean) {
      try {
        const item = page.locator(`.part.activitybar .action-label[aria-label="${name}"]`)
        if (visible) {
          await expect(item).toBeVisible({ timeout: 10_000 })
        } else {
          await expect(item).toHaveCount(0)
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify activity bar item "${name}"`)
      }
    },
    async showTooltipExplorer() {
      try {
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        const ariaLabel = 'Explorer'
        const activityBarItem = activityBar.locator(`.action-label[aria-label^="${ariaLabel}"]`)
        await activityBarItem.hover()
        const tooltip = page.locator('[role="tooltip"]')
        await expect(tooltip).toBeVisible()
        const keyBinding = platform && IsMacos.isMacos(platform) ? '⇧⌘E' : 'Ctrl+Shift+E'
        await expect(tooltip).toHaveText(`Explorer (${keyBinding})`)
      } catch (error) {
        throw new VError(error, `Failed to show explorer tooltip`)
      }
    },
    async showView({ ariaLabel, titleLabel = ariaLabel }: { ariaLabel: string; titleLabel?: string | RegExp }) {
      try {
        await page.waitForIdle()
        const activityBar = page.locator('.part.activitybar')
        await expect(activityBar).toBeVisible()
        await page.waitForIdle()
        const activityBarItem = activityBar.locator(`.action-item:has(.action-label[aria-label^="${ariaLabel}"])`)
        const expanded = await activityBarItem.getAttribute('aria-expanded')
        const sideBar = page.locator('.sidebar')
        const sideBarVisible = await sideBar.isVisible()
        if (!sideBarVisible) {
          await activityBarItem.clickExponential({
            waitFor: sideBar,
          })
        } else if (expanded === 'false') {
          await activityBarItem.click()
        }
        await page.waitForIdle()
        const title = sideBar.locator('.composite.title')
        await expect(title).toHaveText(titleLabel)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show ${ariaLabel.toLowerCase()}`)
      }
    },
  }
}
