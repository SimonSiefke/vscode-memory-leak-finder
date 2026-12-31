import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async hide() {
      try {
        const sideBar = page.locator('.part.sidebar')
        const isVisible = await sideBar.isVisible()
        if (!isVisible) {
          return
        }
        await expect(sideBar).toBeVisible()
        await this.toggle()
        await expect(sideBar).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide side bar`)
      }
    },
    async hideSecondary() {
      try {
        const secondarySideBar = page.locator('.auxiliarybar')
        const isVisible = await secondarySideBar.isVisible()
        if (!isVisible) {
          return
        }
        await expect(secondarySideBar).toBeVisible()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.HideSecondarySideBar)
        await expect(secondarySideBar).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide secondary bar`)
      }
    },
    async moveLeft() {
      try {
        await page.waitForIdle()
        const sideBar = page.locator('.part.sidebar')
        await expect(sideBar).toHaveClass('right')
        await this.togglePosition()
        await expect(sideBar).toHaveClass('left')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to move side bar left`)
      }
    },
    async moveRight() {
      try {
        await page.waitForIdle()
        const sideBar = page.locator('.part.sidebar')
        await expect(sideBar).toHaveClass('left')
        await this.togglePosition()
        await expect(sideBar).toHaveClass('right')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to move side bar right`)
      }
    },
    async resizeWithSecondMouseButton() {
      try {
        await page.waitForIdle()
        const sideBar = page.locator('.part.sidebar')
        const box = await sideBar.boundingBox()
        if (!box) {
          throw new Error('Unable to find bounding box of side bar')
        }
        const isLeft = (await sideBar.getAttribute('class')).includes('left')
        const x = isLeft ? box.x + box.width : box.x
        const y = box.y + box.height / 2
        await page.mouse.mockPointerEvents()
        await page.mouse.move(x, y)
        await page.mouse.down()
        await expect(page.locator('.monaco-sash.vertical.active')).toBeVisible()
        await page.mouse.down({ button: 'right' })
        // move the divider away and back, so that the side bar has the same size after each run
        for (const offset of [30, 60, 90, 120, 90, 60, 30, 0]) {
          await page.mouse.move(isLeft ? x + offset : x - offset, y)
          await page.waitForIdle()
        }
        await page.mouse.up()
        await expect(page.locator('.monaco-sash.vertical.active')).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to resize side bar with a second mouse button`)
      }
    },
    async shouldBeHidden() {
      try {
        const sideBar = page.locator('.part.sidebar')
        await expect(sideBar).toBeHidden()
      } catch (error) {
        throw new VError(error, `Failed to verify that side bar is hidden`)
      }
    },
    async shouldBeLeft() {
      try {
        const sideBar = page.locator('.part.sidebar')
        const className = await sideBar.getAttribute('class')
        if (!className || !className.includes('left')) {
          throw new Error(`Expected side bar to be on the left but got class "${className}"`)
        }
      } catch (error) {
        throw new VError(error, `Failed to verify that side bar is on the left`)
      }
    },
    async shouldBeRight() {
      try {
        const sideBar = page.locator('.part.sidebar')
        const className = await sideBar.getAttribute('class')
        if (!className || !className.includes('right')) {
          throw new Error(`Expected side bar to be on the right but got class "${className}"`)
        }
      } catch (error) {
        throw new VError(error, `Failed to verify that side bar is on the right`)
      }
    },
    async shouldBeVisible() {
      try {
        const sideBar = page.locator('.part.sidebar')
        await expect(sideBar).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that side bar is visible`)
      }
    },
    async shouldHaveTreeItem(name: string) {
      try {
        const row = page.locator('.part.sidebar .monaco-list-row', { hasText: name })
        await expect(row).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that side bar has tree item "${name}"`)
      }
    },
    async shouldHaveView(name: string, visible: boolean) {
      try {
        const header = page.locator('.part.sidebar .pane-header', { hasText: name })
        if (visible) {
          await expect(header).toBeVisible({ timeout: 10_000 })
        } else {
          await expect(header).toHaveCount(0)
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify view "${name}" in side bar`)
      }
    },
    async shouldSecondaryBeVisible() {
      try {
        const secondarySideBar = page.locator('.auxiliarybar')
        await expect(secondarySideBar).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify that secondary side bar is visible`)
      }
    },
    async show() {
      try {
        const sideBar = page.locator('.part.sidebar')
        const isVisible = await sideBar.isVisible()
        if (isVisible) {
          await expect(sideBar).toBeVisible()
          await page.waitForIdle()
          return
        }
        await expect(sideBar).toBeHidden()
        await this.toggle()
        await expect(sideBar).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show side bar`)
      }
    },
    async showSecondary() {
      try {
        const secondarySideBar = page.locator('.auxiliarybar')
        const isVisible = await secondarySideBar.isVisible()
        if (isVisible) {
          await expect(secondarySideBar).toBeVisible()
          await page.waitForIdle()
          return
        }
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.ToggleSecondarySideBarVisibility)
        await expect(secondarySideBar).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show secondary side bar`)
      }
    },
    async toggle() {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.TogglePrimarySideBarVisibility)
      } catch (error) {
        throw new VError(error, `Failed to toggle side bar`)
      }
    },
    async togglePosition() {
      const quickPick = QuickPick.create({
        electronApp,
        expect,
        ideVersion,
        page,
        platform,
        VError,
      })
      await quickPick.executeCommand(WellKnownCommands.TogglePrimarySideBarPosition)
    },
  }
}
