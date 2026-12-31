import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  const getTarget = (name: string) => page.locator('.wizard-source-btn', { hasText: name })
  return {
    async open() {
      try {
        await QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError }).executeCommand('Help: Report Issue...')
        await expect(page.locator('.wizard-source-buttons')).toBeVisible({ timeout: 20_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to open issue reporter`)
      }
    },
    async selectExtension(name: string) {
      try {
        const select = page.locator('.wizard-extension-select .monaco-select-box')
        await expect(select).toBeVisible()
        await select.click()
        const dropdown = page.locator('.monaco-select-box-dropdown-container')
        await expect(dropdown).toBeVisible()
        await dropdown.locator('[role="option"]', { hasText: name }).click()
        await expect(dropdown).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select extension ${name}`)
      }
    },
    async selectTarget(name: string) {
      try {
        const target = getTarget(name)
        await expect(target).toBeVisible()
        await target.click()
        await expect(target).toHaveAttribute('aria-pressed', 'true')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to select issue target ${name}`)
      }
    },
  }
}
