import { join } from 'path'
import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as Exec from '../Exec/Exec.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as Root from '../Root/Root.ts'
import * as WebView from '../WebView/WebView.ts'

export const create = ({ electronApp, expect, ideVersion, page, platform, VError, workspacePath }: CreateParams) => {
  const workspace = workspacePath ?? join(Root.root, '.vscode-test-workspace')

  return {
    async addMarkdownCell() {
      try {
      } catch (error) {
        throw new VError(error, `Failed to add markdown cell`)
      }
    },
    async clearAllOutputs() {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand('Notebook: Clear All Outputs')
      } catch (error) {
        throw new VError(error, `Failed to clear outputs`)
      }
    },
    async createVenv() {
      try {
        await Exec.exec('python3', ['-m', 'venv', '.venv'], { cwd: workspace, env: { ...process.env } })
        await Exec.exec('bash', ['-c', 'source .venv/bin/activate && python -m pip install ipykernel'], {
          cwd: workspace,
          env: { ...process.env },
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to create venv`)
      }
    },
    async executeCell({ expectedOutput, index, kernelSource = '' }: { index: number; kernelSource: string; expectedOutput: string }) {
      try {
        await page.waitForIdle()
        const notebook = page.locator('.notebook-editor')
        await expect(notebook).toBeVisible()
        await page.waitForIdle()
        const cells = notebook.locator('.cell.code')
        const cell = cells.nth(index)
        await expect(cell).toBeVisible()
        const runButton = cell.locator('[role="button"][aria-label^="Execute Cell"]')
        await expect(runButton).toBeVisible()
        await page.waitForIdle()
        await runButton.click()
        await page.waitForIdle()

        if (kernelSource) {
          const quickPick = QuickPick.create({
            electronApp,
            expect,
            ideVersion,
            page,
            platform,
            VError,
          })
          await quickPick.select('Python Environments...', true)
          await quickPick.select(/\.venv/, true)
        }
        if (expectedOutput) {
          const webView = WebView.create({
            electronApp,
            expect,
            ideVersion,
            page,
            platform: '',
            VError,
          })
          const notebookOutput = await webView.shouldBeVisible2({
            extensionId: '',
            hasLineOfCodeCounter: false,
            purpose: 'notebookRenderer',
          })
          const output = notebookOutput.locator('.output_container')
          await expect(output).toBeVisible()
          await page.waitForIdle()
          await expect(output).toHaveText(expectedOutput)
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to execute notebook cell at index ${index}`)
      }
    },
    async mergeCell(cellIndex = 0) {
      try {
        await page.waitForIdle()
        const notebook = page.locator('.notebook-editor')
        await expect(notebook).toBeVisible()
        if (cellIndex === 0) {
          const scrollContainer = notebook.locator('.monaco-scrollable-element').first()
          await expect(scrollContainer).toBeVisible({ timeout: 10_000 })
          await scrollContainer.scrollUp()
          await page.waitForIdle()
        }
        const cells = notebook.locator(':is(.code-cell-row, .markdown-cell-row)')
        await expect(cells.first()).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
        const initialCellCount = await cells.count()
        if (initialCellCount < cellIndex + 2) {
          throw new Error(`Not enough cells to merge (need at least 2, have ${initialCellCount})`)
        }
        const cell = cells.nth(cellIndex)
        await expect(cell).toBeVisible()
        await cell.hover()
        await page.waitForIdle()
        const moreActions = cell.locator('.cell-title-toolbar [aria-label="More Actions..."]')
        await expect(moreActions).toBeVisible()
        await page.waitForIdle()
        await moreActions.click()
        await page.waitForIdle()
        // The cell's "More Actions..." menu is no longer rendered inside a shadow root.
        const contextMenu = page.locator('.context-view.monaco-menu-container .actions-container')
        await expect(contextMenu).toBeVisible()
        await page.waitForIdle()
        const joinAction = contextMenu.locator('.action-item', {
          hasText: 'Join With Next Cell',
        })
        await expect(joinAction).toBeVisible()
        const expectedCellCount = initialCellCount - 1
        for (let attempt = 0; attempt < 3; attempt++) {
          await page.waitForIdle()
          await joinAction.click()
          await page.waitForIdle()
          try {
            await expect(cells).toHaveCount(expectedCellCount, { timeout: 3000 })
            break
          } catch {
            if (!(await contextMenu.isVisible())) {
              break
            }
          }
        }
        await expect(cells).toHaveCount(expectedCellCount, { timeout: 10_000 })
        if (await contextMenu.isVisible()) {
          await page.keyboard.press('Escape')
          await page.waitForIdle()
          await expect(contextMenu).toBeHidden({ timeout: 10_000 })
        }
        await page.waitForIdle()
        await expect(cells.nth(cellIndex).locator('.view-line').nth(1)).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to merge notebook cell at index ${cellIndex}`)
      }
    },
    async removeMarkdownCell() {
      try {
      } catch (error) {
        throw new VError(error, `Failed to remove markdown cell`)
      }
    },
    async scrollDown() {
      try {
        await page.waitForIdle()
        const scrollContainer = page.locator('.notebook-editor .monaco-scrollable-element')
        await expect(scrollContainer).toBeVisible()
        await scrollContainer.scrollDown()
      } catch (error) {
        throw new VError(error, `Failed to scroll down in notebook`)
      }
    },
    async scrollUp() {
      try {
        await page.waitForIdle()
        const scrollContainer = page.locator('.notebook-editor .monaco-scrollable-element')
        await expect(scrollContainer).toBeVisible()
        await scrollContainer.scrollUp()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll up in notebook`)
      }
    },
    // Leaves the editor of the focused cell, so that the keys below move between cells.
    async leaveCellEditor() {
      try {
        await page.keyboard.press('Escape')
        const focusedInput = page.locator('.notebook-editor .cell-list-container .monaco-editor.focused')
        await expect(focusedInput).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to leave the notebook cell editor`)
      }
    },
    // A markdown cell hides its editor and shows the preview again. Escape closes a visible notification first.
    async leaveMarkdownCellEditor() {
      try {
        await page.keyboard.press('Escape')
        const editor = page.locator('.notebook-editor .markdown-cell-row').first().locator('.monaco-editor')
        await expect(editor).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to leave the markdown cell editor`)
      }
    },
    // The list ignores the wheel events of scrollDown, so this uses the keys for the last and first cell.
    async scrollFirstCellOutOfView() {
      try {
        await page.waitForIdle()
        await page.keyboard.press('Control+End')
        const firstRow = page.locator('.notebook-editor .cell-list-container .monaco-list-row[data-index="0"]')
        await expect(firstRow).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll the first notebook cell out of view`)
      }
    },
    async scrollFirstCellIntoView() {
      try {
        await page.keyboard.press('Control+Home')
        const editor = page.locator('.notebook-editor .cell-list-container .monaco-list-row[data-index="0"] .monaco-editor')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to scroll the first notebook cell into view`)
      }
    },
    async focusCell(index = 0) {
      try {
        const editor = page.locator(`.notebook-editor .cell-list-container .monaco-list-row[data-index="${index}"] .monaco-editor`)
        await expect(editor).toBeVisible()
        const line = editor.locator('.view-line').first()
        await expect(line).toBeVisible()
        await line.click()
        await expect(editor.locator(':is(.native-edit-context, .inputarea)').first()).toBeFocused()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to focus notebook cell ${index}`)
      }
    },
    async focusReplInput() {
      try {
        const input = page.locator('.interactive-editor .input-cell-container :is(.native-edit-context, .inputarea)')
        await expect(input).toBeVisible()
        await input.focus()
        await expect(input).toBeFocused()
      } catch (error) {
        throw new VError(error, 'Failed to focus REPL input')
      }
    },
    async shouldHaveCellCount(count: number) {
      try {
        // the extension that opens the notebook can take long to start
        await expect(page.locator('.notebook-editor .code-cell-row')).toHaveCount(count, { timeout: 30_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that the notebook has ${count} code cells`)
      }
    },
    async shouldHaveCellExecutionState({ index, state }: { index: number; state: 'error' | 'success' }) {
      try {
        const notebook = page.locator('.notebook-editor')
        // the extension that opens the notebook can take long to start
        await expect(notebook).toBeVisible({ timeout: 30_000 })
        const cell = notebook.locator('.code-cell-row').nth(index)
        await expect(cell).toBeVisible()
        const stateIcon = cell.locator(`.cell-statusbar-container .codicon-notebook-state-${state}`)
        await expect(stateIcon).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify notebook cell ${index} execution state ${state}`)
      }
    },
    async shouldHaveCellText({ index, text }: { index: number; text: string }) {
      try {
        const line = page.locator('.notebook-editor .code-cell-row').nth(index).locator('.view-line').first()
        await expect(line).toBeVisible()
        // the editor renders spaces as non-breaking spaces
        await expect(line).toHaveText(text.replaceAll(' ', '\u00a0'))
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that notebook cell ${index} has text "${text}"`)
      }
    },
    async shouldHaveKernel(expectedKernel: string) {
      try {
        const kernelLabel = page.locator('.kernel-action-view-item .kernel-label')
        await expect(kernelLabel).toHaveText(expectedKernel, { timeout: 30_000 })
      } catch (error) {
        throw new VError(error, `Failed to verify notebook kernel ${expectedKernel}`)
      }
    },
    async shouldHaveOutput(expectedOutput: string) {
      try {
        const notebook = page.locator('.notebook-editor')
        await expect(notebook).toBeVisible()
        const outputContainer = page.locator('.notebookOverlay .output-inner-container')
        await expect(outputContainer).toBeVisible({ timeout: 15_000 })
        const url = /purpose=notebookRenderer/
        const childPage = await page.waitForIframe({
          injectUtilityScript: false,
          url,
        })
        const notebookOutput = await childPage.waitForSubIframe({ url })
        await expect(notebookOutput.locator('.output_container')).toHaveText(expectedOutput, { timeout: 15_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify notebook output ${expectedOutput}`)
      }
    },
    async splitCell(cellIndex = 0) {
      try {
        await page.waitForIdle()
        const notebook = page.locator('.notebook-editor')
        await expect(notebook).toBeVisible()
        if (cellIndex === 0) {
          const scrollContainer = notebook.locator('.monaco-scrollable-element').first()
          await expect(scrollContainer).toBeVisible({ timeout: 10_000 })
          await scrollContainer.scrollUp()
          await page.waitForIdle()
        }
        const cells = notebook.locator(':is(.code-cell-row, .markdown-cell-row)')
        await expect(cells.first()).toBeVisible({ timeout: 10_000 })
        await page.waitForIdle()
        const initialCellCount = await cells.count()
        if (initialCellCount < cellIndex + 1) {
          throw new Error(`Cell at index ${cellIndex} does not exist`)
        }
        const expectedCellCount = initialCellCount + 1
        for (let attempt = 0; attempt < 3; attempt++) {
          const cell = cells.nth(cellIndex)
          await expect(cell).toBeVisible()
          const editor = cell.locator('.monaco-editor')
          const editorInput =
            ideVersion && typeof ideVersion === 'object' && 'minor' in ideVersion && ideVersion.minor <= 100
              ? editor.locator('.inputarea')
              : editor.locator('.native-edit-context')
          const splitLine = editor.locator('.view-line').nth(1)
          await expect(splitLine).toBeVisible({ timeout: 10_000 })
          await page.waitForIdle()
          await splitLine.click()
          await page.waitForIdle()
          await expect(editorInput).toBeFocused()
          await page.waitForIdle()
          await page.keyboard.press('Home')
          await page.waitForIdle()
          await cell.hover()
          await page.waitForIdle()
          const splitAction = cell.locator('.cell-title-toolbar [aria-label^="Split Cell"]')
          if (await splitAction.isVisible()) {
            await page.waitForIdle()
            await splitAction.click()
          } else {
            const quickPick = QuickPick.create({
              electronApp,
              expect,
              ideVersion,
              page,
              platform,
              VError,
            })
            await quickPick.executeCommand('Notebook: Split Cell')
          }
          await page.waitForIdle()
          try {
            await expect(cells).toHaveCount(expectedCellCount, { timeout: 3000 })
            break
          } catch {
            if ((await cells.count()) !== initialCellCount) {
              break
            }
          }
        }
        await expect(cells).toHaveCount(expectedCellCount, { timeout: 10_000 })
      } catch (error) {
        throw new VError(error, `Failed to split notebook cell at index ${cellIndex}`)
      }
    },
    async stopCellExecution(index: number) {
      try {
        await page.waitForIdle()
        const notebook = page.locator('.notebook-editor')
        await expect(notebook).toBeVisible()
        const cell = notebook.locator('.cell.code').nth(index)
        await expect(cell).toBeVisible()
        // The stop button replaces the run button only while the cell is executing.
        const stopButton = cell.locator('[role="button"][aria-label^="Stop Cell Execution"]')
        await expect(stopButton).toBeVisible()
        await page.waitForIdle()
        await stopButton.click()
        await page.waitForIdle()
        const runButton = cell.locator('[role="button"][aria-label^="Execute Cell"]')
        await expect(runButton).toBeVisible({ timeout: 15_000 })
        await expect(stopButton).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to stop notebook cell execution at index ${index}`)
      }
    },
    async editMarkdownCell() {
      try {
        const cell = page.locator('.notebook-editor .markdown-cell-row').first()
        await expect(cell).toBeVisible()
        const indicator = cell.locator('.cell-focus-indicator-left')
        await indicator.click()
        await page.waitForIdle()
        await page.keyboard.press('Enter')
        const editor = cell.locator('.monaco-editor')
        await expect(editor).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to edit markdown cell`)
      }
    },
    async shouldHaveLineNumbers(enabled: boolean) {
      try {
        const lineNumbers = page.locator('.notebook-editor .cell .line-numbers').first()
        if (enabled) {
          await expect(lineNumbers).toBeVisible()
        } else {
          await expect(lineNumbers).toBeHidden()
        }
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify notebook line numbers`)
      }
    },
    async shouldHaveVariable(name: string) {
      try {
        const row = page.locator('.debug-pane .monaco-list-row .name', { hasText: `${name}:` })
        // the first time, extensions are activated before the view is shown
        await expect(row).toBeVisible({ timeout: 20_000 })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify notebook variable ${name}`)
      }
    },
    async shouldHaveNoVariables() {
      try {
        const rows = page.locator('.debug-pane .monaco-list-row .name')
        await expect(rows).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to verify that the notebook variables view is hidden`)
      }
    },
    // the focus must be on the cell list and not in a cell editor
    async undo() {
      try {
        await page.keyboard.press('Control+Z')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to undo in notebook`)
      }
    },
    async redo() {
      try {
        await page.keyboard.press('Control+Shift+Z')
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to redo in notebook`)
      }
    },
  }
}
