import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as ContextMenu from '../ContextMenu/ContextMenu.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  return {
    async clearAllResults() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ClearAllTestResults)
        const outputPeek = page.locator('.test-output-peek-tree')
        const rows = outputPeek.locator('.monaco-list-row')
        await expect(rows).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to clear all test results')
      }
    },
    async closePeek() {
      try {
        const peek = page.locator('.monaco-editor .test-output-peek')
        await expect(peek).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(peek).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to close test peek')
      }
    },
    async focusOnTestExplorerView() {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.FocusOnTestExplorerView)
        await page.waitForIdle()
        const testExplorer = page.locator('.test-explorer')
        await expect(testExplorer).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to focus test explorer')
      }
    },
    async peekOutput() {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand('Test: Peek Output')
        const peek = page.locator('.monaco-editor .test-output-peek')
        await expect(peek).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to peek test output')
      }
    },
    async runAllTests({ expectedRowCount, expectedTestOutputRowCount }: { expectedRowCount: number; expectedTestOutputRowCount: number }) {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.RunAllTests)
        await page.waitForIdle()
        const testExplorer = page.locator('.test-explorer')
        await expect(testExplorer).toBeVisible()
        await page.waitForIdle()
        const summary = testExplorer.locator('.result-summary')
        await expect(summary).toBeVisible()
        await page.waitForIdle()
        const tree = page.locator('.test-explorer-tree')
        await expect(tree).toBeVisible()
        await page.waitForIdle()
        const rows = tree.locator('.monaco-list-row')
        await expect(rows).toHaveCount(expectedRowCount)
        await page.waitForIdle()
        const otherRows = page.locator('.test-output-peek-tree .monaco-list-row')
        await expect(otherRows).toHaveCount(expectedTestOutputRowCount, {
          timeout: 30_000,
        })
        const runningStatus = summary.locator('.codicon-loading')
        await expect(runningStatus).toHaveCount(0, {
          timeout: 30_000,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to run all tests')
      }
    },
    async runAllTestsWithCoverage(): Promise<void> {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.RunAllTestsWithCoverage)
        await page.waitForIdle()
        const testExplorer = page.locator('.test-explorer')
        await expect(testExplorer).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to run all tests with coverage')
      }
    },
    async openCoverage(): Promise<void> {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.OpenTestCoverage)
        await page.waitForIdle()
        const rows = page.locator('.test-coverage-list-item')
        await expect(rows.first()).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to open test coverage')
      }
    },
    async shouldHaveCoverageRows(expectedRows: readonly { file: string; percent: string }[]): Promise<void> {
      try {
        const rows = page.locator('.test-coverage-list-item')
        await expect(rows).toHaveCount(expectedRows.length)
        for (let i = 0; i < expectedRows.length; i++) {
          const { file, percent } = expectedRows[i]
          const row = rows.nth(i)
          await expect(row.locator('.label-name')).toHaveText(file)
          await expect(row.locator('.test-coverage-bars .tpc')).toHaveText(percent)
        }
      } catch (error) {
        throw new VError(error, `Failed to verify coverage rows`)
      }
    },
    async shouldHaveCoverageDecorations({ hit, miss }: { hit: number; miss: number }): Promise<void> {
      try {
        const editor = page.locator('.part.editor .monaco-editor')
        await expect(editor).toBeVisible()
        await expect(editor.locator('.coverage-deco-gutter.coverage-deco-hit')).toHaveCount(hit, { timeout: 15_000 })
        await expect(editor.locator('.coverage-deco-gutter.coverage-deco-miss')).toHaveCount(miss, { timeout: 15_000 })
      } catch (error) {
        throw new VError(error, `Failed to verify coverage decorations`)
      }
    },
    async toggleInlineCoverage({ enabled }: { enabled: boolean }): Promise<void> {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ToggleInlineCoverage)
        await page.waitForIdle()
        const inline = page.locator('.part.editor .monaco-editor .coverage-deco-inline')
        if (enabled) {
          await expect(inline.first()).toBeVisible({ timeout: 10_000 })
        } else {
          await expect(inline).toHaveCount(0, { timeout: 10_000 })
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to toggle inline coverage`)
      }
    },
    async closeCoverage(): Promise<void> {
      try {
        const quickPick = QuickPick.create({ electronApp, expect, ideVersion, page, platform, VError })
        await quickPick.executeCommand(WellKnownCommands.ClearTestCoverage)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to clear test coverage`)
      }
    },
    async shouldHaveNoCoverage(): Promise<void> {
      try {
        await expect(page.locator('.coverage-deco-gutter')).toHaveCount(0, { timeout: 10_000 })
        await expect(page.locator('.coverage-deco-inline')).toHaveCount(0)
        await expect(page.locator('.test-coverage-list-item')).toHaveCount(0)
      } catch (error) {
        throw new VError(error, `Failed to verify that no test coverage is shown`)
      }
    },
    async setViewMode(mode: 'List' | 'Tree') {
      try {
        const contextMenu = ContextMenu.create({ electronApp, expect, ideVersion, page, platform, VError })
        const moreActions = page.locator('.part.sidebar [aria-label^="Views and More Actions"]')
        await expect(moreActions).toBeVisible()
        await moreActions.click()
        await contextMenu.select(`View as ${mode}`)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to view tests as ${mode}`)
      }
    },
    async shouldHaveSummary(text: string | RegExp, timeout = 30_000): Promise<void> {
      const summary = page.locator('.test-explorer .result-summary')
      await expect(summary).toBeVisible()
      await expect(page.locator('.test-explorer .result-summary > div:last-of-type')).toHaveText(text, { timeout })
      await expect(summary.locator('.codicon-loading')).toHaveCount(0, { timeout })
    },
    async runTask(taskName: string): Promise<void> {
      try {
        await page.waitForIdle()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand('Tasks: Run Task')
        await page.waitForIdle()
        await quickPick.select(taskName)
        await page.waitForIdle()
        const panel = page.locator('.part.panel')
        await expect(panel).toBeVisible()
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        await expect(terminal).toBeVisible()
        await page.waitForIdle()
        const terminalActions = page.locator('[aria-label="Terminal actions"]')
        await expect(terminalActions).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to run task ${taskName}`)
      }
    },
    async shouldHaveTestFailure(): Promise<void> {
      try {
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        await expect(terminal).toBeVisible()
        await page.waitForIdle()
        const errorDecoration = terminal.locator('.codicon-terminal-decoration-error, .codicon-error')
        await expect(errorDecoration.first()).toBeVisible({ timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to verify test failure')
      }
    },
    async shouldHaveTestSuccess(): Promise<void> {
      try {
        await page.waitForIdle()
        const terminal = page.locator('.terminal')
        await expect(terminal).toBeVisible()
        await page.waitForIdle()
        const successDecoration = terminal.locator('.codicon-terminal-decoration-success, .codicon-check')
        await expect(successDecoration.first()).toBeVisible({ timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, 'Failed to verify test success')
      }
    },
  }
}
