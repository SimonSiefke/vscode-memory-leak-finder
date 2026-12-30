import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async enterZenMode() {
      try {
        const indicator = page.locator(`.nostatusbar.fullscreen`)
        await expect(indicator).toBeHidden()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleZenMode)
        await expect(indicator).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to enter zen mode`)
      }
    },
    async leaveZenMode() {
      try {
        const indicator = page.locator(`.nostatusbar.fullscreen`)
        await expect(indicator).toBeVisible()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.ViewToggleZenMode)
        await expect(indicator).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to leave zen mode`)
      }
    },
    async setCenteredLayout(centered: boolean) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('View: Toggle Centered Layout')
        await expect(page.locator('.centered-layout-margin')).toHaveCount(centered ? 2 : 0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set centered layout to ${centered}`)
      }
    },
    async setStatusBarVisible(visible: boolean) {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'View: Toggle Status Bar Visibility',
        )
        const statusBar = page.locator('.part.statusbar')
        if (visible) {
          await expect(statusBar).toBeVisible()
        } else {
          await expect(statusBar).toBeHidden()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to set status bar visibility to ${visible}`)
      }
    },
    async getWindowWidth() {
      try {
        return await page.evaluate({ expression: 'window.innerWidth' })
      } catch (error) {
        throw new VError(error, `Failed to get window width`)
      }
    },
    async zoom(command: 'View: Zoom In' | 'View: Zoom Out' | 'View: Reset Zoom') {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(command)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to zoom`)
      }
    },
    async toggleTheme(expected: 'light' | 'dark') {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand(
          'Preferences: Toggle between Light/Dark Themes',
          { pressKeyOnce: true },
        )
        await expect(page.locator('.monaco-workbench')).toHaveClass(expected === 'light' ? 'vs' : 'vs-dark')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to toggle to ${expected} theme`)
      }
    },
  }
}
