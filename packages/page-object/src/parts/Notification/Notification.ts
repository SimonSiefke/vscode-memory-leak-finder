import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async closeAll({ force = false } = {}) {
      try {
        await page.waitForIdle()
        const toastContainer = page.locator('.notifications-toasts')
        if (!force) {
          await expect(toastContainer).toBeVisible()
        }
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.CloseAllNotifications)
        await expect(toastContainer).toBeHidden()
        await page.waitForIdle()
        await expect(toastContainer).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to close notifications`)
      }
    },
    async waitForItem(expectedMessage: string, { timeout = 60_000 } = {}) {
      try {
        // the first command of an extension can take long, because the extension host is still starting
        const item = page.locator(`.notifications-list-container [aria-label^="Info: ${expectedMessage}"]`)
        await expect(item).toBeVisible({ timeout })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to wait for notification ${expectedMessage}`)
      }
    },
    async shouldHaveItem(expectedMessage: string) {
      try {
        await page.waitForIdle()
        const toasts = page.locator('.notifications-toasts')
        await expect(toasts).toBeVisible({ timeout: 10_000 })
        const notificationList = page.locator('.notifications-list-container')
        await expect(notificationList).toBeVisible()
        await page.waitForIdle()
        const item = notificationList.locator(`[aria-label^="Info: ${expectedMessage}"]`)
        await expect(item).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to check notification ${expectedMessage}`)
      }
    },
    async shouldHaveMessage(expectedMessage: string) {
      try {
        await page.waitForIdle()
        const message = page.locator('.notifications-toasts .notification-list-item-message', {
          hasExactText: expectedMessage,
        })
        await expect(message).toBeVisible({ timeout: 30_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify notification message ${expectedMessage}`)
      }
    },
  }
}
