import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  const comment = page.locator('.review-widget')
  return {
    async collapseAll() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Comments: Collapse All Comments')
        await expect(comment).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to collapse all comments`)
      }
    },
    async expandAll() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Comments: Expand All Comments')
        await expect(comment).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to expand all comments`)
      }
    },
    async shouldBeHidden() {
      try {
        await expect(comment).toBeHidden({ timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that the comment is hidden`)
      }
    },
    async shouldBeVisible() {
      try {
        await expect(comment).toBeVisible({ timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that the comment is visible`)
      }
    },
  }
}
