import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ expect, page, VError, electronApp, ideVersion, platform }: CreateParams) => {
  return {
    async show() {
      const index = await page.locator('.webview').count()
      const quickPick = QuickPick.create({ page, expect, VError, electronApp, ideVersion, platform })
      await quickPick.executeCommand(WellKnownCommands.MarkdownOpenPreviewToTheSide)
      return this.shouldBeVisible(index)
    },
    async shouldBeVisible(indexOrOptions: number | { useSingleIframe?: boolean } = 0) {
      const index = typeof indexOrOptions === 'number' ? indexOrOptions : 0
      const useSingleIframe = typeof indexOrOptions === 'object' && indexOrOptions.useSingleIframe === true
      try {
        await page.waitForIdle()
        const webView = page.locator('.webview').nth(index)
        await expect(webView).toBeVisible()
        await page.waitForIdle()
        const childPage = await page.waitForIframe({
          index,
          injectUtilityScript: false,
          url: useSingleIframe
            ? /^vscode-webview:\/\/vscode\.markdown-language-features\//
            : /extensionId=vscode.markdown-language-features/,
        })
        const contentFrame = useSingleIframe
          ? childPage
          : await childPage.waitForSubIframe({
              url: /extensionId=vscode.markdown-language-features/,
            })
        await contentFrame.waitForIdle()
        const markDown = contentFrame.locator('.markdown-body')
        await expect(markDown).toBeVisible()
        await contentFrame.waitForIdle()
        await page.waitForIdle()
        return contentFrame
      } catch (error) {
        throw new VError(error, `Failed to check that markdown preview is visible`)
      }
    },
    async shouldHaveCodeBlocks(subFrame: any, count: number) {
      try {
        await page.waitForIdle()
        const codeBlocks = subFrame.locator('pre code')
        await expect(codeBlocks).toHaveCount(count)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to check that markdown preview has ${count} code blocks`)
      }
    },
    async shouldHaveCodeBlockWithLanguage(subFrame: any, language: string) {
      try {
        await page.waitForIdle()
        const codeBlock = subFrame.locator(`pre code.language-${language}`)
        await expect(codeBlock).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to check that markdown preview has code block with language ${language}`)
      }
    },
    async shouldShowHeading(id: string, index = 0) {
      // Switching the previewed document reloads the preview's inner frame, which
      // destroys the execution context of a frame found before the reload.
      // Look the frame up again until it shows the expected heading.
      const maxAttempts = 5
      for (let attempt = 1; ; attempt++) {
        try {
          const subFrame = await this.shouldBeVisible(index)
          await this.shouldHaveHeading(subFrame, id)
          return subFrame
        } catch (error) {
          if (attempt >= maxAttempts) {
            throw error
          }
          await page.waitForIdle()
        }
      }
    },
    async shouldHaveHeading(subFrame: any, id: string) {
      try {
        await subFrame.waitForIdle()
        await page.waitForIdle()
        const heading = subFrame.locator(`#${id}`)
        await expect(heading).toBeVisible()
        await subFrame.waitForIdle()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to check that markdown preview has heading ${id}`)
      }
    },
  }
}
