import { moveMouse } from '../MoveMouse/MoveMouse.ts'
import type { CreateParams } from '../CreateParams/CreateParams.ts'
import * as QuickPick from '../QuickPick/QuickPick.ts'
import * as WellKnownCommands from '../WellKnownCommands/WellKnownCommands.ts'

const escapeForRegExp = (value: string): string => {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const getStackFrameLabelPattern = (file: string, line: number): RegExp => {
  const filePattern = file.split(/[\\/]/).map(escapeForRegExp).join('[\\\\/]')
  return new RegExp(`^Stack Frame <anonymous>, line ${line}, (?:.*[\\\\/])?${filePattern}$`)
}

export const create = ({ electronApp, expect, ideVersion, page, platform, VError }: CreateParams) => {
  const getWatchHeader = () => page.locator('.pane-header[aria-label^="Watch Section"]')
  const getWatchRows = () => page.locator('.debug-watch .monaco-list-row')
  const showWatch = async () => {
    const header = getWatchHeader()
    await expect(header).toBeVisible()
    await page.waitForIdle()
    if ((await header.getAttribute('aria-expanded')) === 'false') {
      await header.click()
      await page.waitForIdle()
    }
    await expect(header).toHaveAttribute('aria-expanded', 'true')
    return header
  }
  const clickWatchAction = async (label: string) => {
    const header = await showWatch()
    // Pane header actions are only displayed while the header is hovered or focused.
    await header.focus()
    await expect(header).toHaveClass('focused')
    await page.waitForIdle()
    const action = header.locator(`[role="button"][aria-label^="${label}"]`)
    await expect(action).toBeVisible()
    await action.click()
    await page.waitForIdle()
  }
  return {
    async addWatchExpression(expression: string) {
      try {
        await clickWatchAction('Add Expression')
        const input = page.locator('.debug-watch input[aria-label="Type watch expression"]')
        await expect(input).toBeVisible()
        await expect(input).toBeFocused()
        await input.type(expression)
        await page.keyboard.press('Enter')
        await expect(input).toBeHidden()
        const row = page.locator(`.debug-watch .monaco-list-row[aria-label^="${expression}, value "]`)
        await expect(row).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to add watch expression ${expression}`)
      }
    },
    async continue() {
      try {
        const debugToolBar = page.locator('.debug-toolbar')
        await expect(debugToolBar).toBeVisible()
        const continueButton = debugToolBar.locator('[aria-label^="Continue"]')
        await expect(continueButton).toBeVisible()
        await continueButton.click()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to continue`)
      }
    },
    async pause() {
      try {
        const debugToolBar = page.locator('.debug-toolbar')
        await expect(debugToolBar).toBeVisible()
        const pauseButton = debugToolBar.locator('[aria-label^="Pause"]')
        await expect(pauseButton).toBeVisible()
        await page.waitForIdle()
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.DebugPause)
        await page.waitForIdle()
        await expect(pauseButton).toBeHidden({
          timeout: 30_000,
        })
        const continueButton = debugToolBar.locator('[aria-label^="Continue"]')
        await expect(continueButton).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to pause`)
      }
    },
    async removeAllWatchExpressions() {
      try {
        await clickWatchAction('Remove All Expressions')
        await expect(getWatchRows()).toHaveCount(0)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to remove all watch expressions`)
      }
    },
    async removeAllBreakpoints() {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.RemoveAllBreakpoints)
      } catch (error) {
        throw new VError(error, `Failed to remove all breakpoints`)
      }
    },
    async runAndWaitForDebugConsoleOutput({
      debugConfiguration,
      debugLabel,
      output,
    }: {
      debugConfiguration: string
      debugLabel: string
      output?: string
    }) {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.ShowRunAndDebug)
        await page.waitForIdle()
        await this.startRunAndDebug({
          debugConfiguration,
          debugLabel,
        })
        if (output) {
          await this.waitForDebugConsoleOutput({ output })
        }
      } catch (error) {
        throw new VError(error, `Failed to run debugger`)
      }
    },
    async runAndWaitForPaused({
      callStackSize,
      debugConfiguration,
      debugLabel,
      file,
      hasCallStack,
      line,
      viaIcon,
    }: {
      callStackSize: number
      debugConfiguration: string
      debugLabel: string
      file: string
      hasCallStack?: boolean
      line: number
      viaIcon?: boolean
    }) {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.ShowRunAndDebug)
        await page.waitForIdle()
        await this.startRunAndDebug({ debugConfiguration, debugLabel, viaIcon })
        await this.waitForPaused({
          callStackSize,
          file,
          ...(hasCallStack !== undefined && { hasCallStack }),
          line,
        })
      } catch (error) {
        throw new VError(error, `Failed to run debugger`)
      }
    },
    async setPauseOnExceptions({
      pauseOnCaughtExceptions,
      pauseOnExceptions,
    }: {
      pauseOnCaughtExceptions: boolean
      pauseOnExceptions: boolean
    }) {
      try {
        await page.waitForIdle()
        const breakpoints = page.locator('.debug-breakpoints')
        await expect(breakpoints).toBeVisible()
        await page.waitForIdle()
        // console.log({ ideVersion })
        if (ideVersion.minor >= 108) {
          const caughtException = breakpoints.locator('[aria-label="Caught Exceptions"] [role="checkbox"]')
          await expect(caughtException).toBeVisible()
          await page.waitForIdle()
          const uncaughtException = breakpoints.locator('[aria-label="Uncaught Exceptions"] [role="checkbox"]')
          await expect(uncaughtException).toBeVisible()
          await page.waitForIdle()
          const exceptionChecked = await caughtException.getAttribute('aria-checked')
          const uncaughtExceptionChecked = await uncaughtException.getAttribute('aria-checked')
          const sameExceptionChecked =
            (exceptionChecked === 'true' && pauseOnCaughtExceptions) || (exceptionChecked === 'false' && !pauseOnCaughtExceptions)
          const sameUncaughtExceptionChecked =
            (uncaughtExceptionChecked === 'true' && pauseOnExceptions) || (uncaughtExceptionChecked === 'false' && !pauseOnExceptions)
          if (!sameExceptionChecked) {
            await caughtException.click()
            await page.waitForIdle()
          }
          if (!sameUncaughtExceptionChecked) {
            await uncaughtException.click()
            await page.waitForIdle()
          }
        } else {
          const exception = breakpoints.locator('[aria-label="Caught Exceptions"] input[type="checkbox"]')
          await expect(exception).toBeVisible()
          await page.waitForIdle()
          const uncaughtException = breakpoints.locator('[aria-label="Uncaught Exceptions"] input[type="checkbox"]')
          await expect(uncaughtException).toBeVisible()
          await page.waitForIdle()
          await exception.setChecked(pauseOnExceptions)
          await uncaughtException.setChecked(pauseOnCaughtExceptions)
          await page.waitForIdle()
        }
      } catch (error) {
        throw new VError(error, `Failed to set pause on exceptions`)
      }
    },
    async setValue({
      newVariableValue,
      scopeName = 'Scope Module',
      variableName,
      variableValue,
    }: {
      variableName: string
      variableValue: string
      newVariableValue: string
      scopeName: string
    }) {
      try {
        const debugVariables = page.locator('.debug-variables')
        const scope = debugVariables.locator(`[aria-label="${scopeName}"]`)
        await expect(scope).toBeVisible()
        const isExpanded = await scope.getAttribute('aria-expanded')
        if (isExpanded === 'false') {
          const scopeModuleText = scope.locator('.monaco-highlighted-label')
          await scopeModuleText.click()
        }
        await expect(scope).toHaveAttribute('aria-expanded', 'true')
        const variableRow = debugVariables.locator(`[aria-label="${variableName}, value ${variableValue}"]`)
        await variableRow.dblclick()
        const input = page.locator('input[aria-label="Type new variable value"]')
        await expect(input).toBeVisible()
        await expect(input).toHaveValue(variableValue)
        await input.type(newVariableValue)
        await input.blur()
        await expect(input).toBeHidden()
        const newVariableRow = debugVariables.locator(`[aria-label="${variableName}, value ${newVariableValue}"]`)
        await expect(newVariableRow).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to set variable value for ${variableName}`)
      }
    },
    async shouldHaveNoWatchExpressions() {
      try {
        await showWatch()
        await expect(getWatchRows()).toHaveCount(0)
      } catch (error) {
        throw new VError(error, `Failed to verify that there are no watch expressions`)
      }
    },
    async shouldHaveWatchExpression({ expression, value }: { expression: string; value: string }) {
      try {
        await showWatch()
        const row = page.locator(`.debug-watch .monaco-list-row[aria-label="${expression}, value ${value}"]`)
        await expect(row).toBeVisible()
      } catch (error) {
        throw new VError(error, `Failed to verify watch expression ${expression} with value ${value}`)
      }
    },
    async hideVariableHoverWithMouse() {
      try {
        await moveMouse(page, page.locator('.part.editor .view-line').first())
        await expect(page.locator('.monaco-hover .debug-var-hover-pre')).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to hide the variable hover`)
      }
    },
    async showVariableLinkHoverWithMouse({ variableName, variableValue }: { variableName: string; variableValue: string }) {
      try {
        const row = page.locator(`.debug-variables [aria-label="${variableName}, value ${variableValue}"]`)
        await expect(row).toBeVisible()
        await moveMouse(page, row.locator('.value'))
        const content = page.locator('.monaco-hover .debug-var-hover-pre')
        await expect(content).toBeVisible()
        await expect(content).toHaveText(variableValue)
        await expect(content.locator('a')).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to show the hover of variable ${variableName}`)
      }
    },
    async startRunAndDebug({ debugConfiguration = '', debugLabel = 'Node.js', viaIcon = false } = {}) {
      try {
        if (viaIcon) {
          const icon = page.locator('.codicon-debug-start')
          await expect(icon).toBeVisible()
          await page.waitForIdle()
          await icon.click()
          await page.waitForIdle()
        } else {
          await page.waitForIdle()
          const button = page.locator('.monaco-button:has-text("Run and Debug")')
          await expect(button).toBeVisible()
          await page.waitForIdle()
          await button.click()
        }
        await page.waitForIdle()
        const quickPickWidget = page.locator('.quick-input-widget')
        const debugToolBar = page.locator('.debug-toolbar')
        const waitForQuickPickOrDebugToolBar = async () => {
          const startTime = Date.now()
          while (Date.now() - startTime < 15_000) {
            if (await quickPickWidget.isVisible().catch(() => false)) {
              return 1
            }
            if (await debugToolBar.isVisible().catch(() => false)) {
              return 2
            }
            await new Promise((resolve) => setTimeout(resolve, 250))
          }
          return 0
        }
        const value = await waitForQuickPickOrDebugToolBar()
        if (value === 1) {
          const option = page.locator(`[role="option"][aria-label^="${debugLabel}"]`)
          await expect(quickPickWidget).toBeVisible()

          await page.waitForIdle()
          await option.click()
          await page.waitForIdle()

          if (debugConfiguration) {
            const quickPick = QuickPick.create({
              electronApp,
              expect,
              ideVersion,
              page,
              platform,
              VError,
            })
            await quickPick.select(debugConfiguration)
            await page.waitForIdle()
          }
        }
        await expect(debugToolBar).toBeVisible({
          timeout: 30_000,
        })

        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to start run and debug`)
      }
    },
    async step({
      callStackSize: callStackSize,
      file: file,
      hasCallStack = true,
      line: line,
    }: {
      file: string
      line: number
      callStackSize: number
      hasCallStack?: boolean
    }) {
      try {
        const quickPick = QuickPick.create({
          electronApp,
          expect,
          ideVersion,
          page,
          platform,
          VError,
        })
        await quickPick.executeCommand(WellKnownCommands.DebugStepOver)
        await page.waitForIdle()
        await this.waitForPaused({
          callStackSize: callStackSize,
          file: file,
          hasCallStack,
          line: line,
        })
      } catch (error) {
        throw new VError(error, `Failed to step over`)
      }
    },
    async stepInto({
      expectedCallStackSize,
      expectedFile,
      expectedPauseLine,
      hasCallStack,
    }: {
      expectedFile: string
      expectedPauseLine: number
      expectedCallStackSize: number
      hasCallStack: boolean
    }) {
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
        await quickPick.executeCommand(WellKnownCommands.DebugStepInto, {
          pressKeyOnce: true,
        })
        await page.waitForIdle()
        await this.waitForPaused({
          callStackSize: expectedCallStackSize,
          file: expectedFile,
          hasCallStack,
          line: expectedPauseLine,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to step into`)
      }
    },
    async stepOutOf({
      expectedCallStackSize,
      expectedFile,
      expectedPauseLine,
      hasCallStack,
    }: {
      expectedFile: string
      expectedPauseLine: number
      expectedCallStackSize: number
      hasCallStack: boolean
    }) {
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
        await quickPick.executeCommand(WellKnownCommands.DebugStepOut, {
          pressKeyOnce: true,
        })
        await page.waitForIdle()
        await this.waitForPaused({
          callStackSize: expectedCallStackSize,
          file: expectedFile,
          hasCallStack,
          line: expectedPauseLine,
        })
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to step out`)
      }
    },
    async stop() {
      try {
        await page.waitForIdle()
        const debugToolBar = page.locator('.debug-toolbar')
        await expect(debugToolBar).toBeVisible()
        await page.waitForIdle()
        const stopButton = debugToolBar.locator('[aria-label^="Stop"]')
        await expect(stopButton).toBeVisible()
        await page.waitForIdle()
        await stopButton.click()
        await expect(stopButton).toBeHidden({
          timeout: 30_000,
        })
        await expect(debugToolBar).toBeHidden()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to stop`)
      }
    },
    async takeCpuProfile({ seconds }: { seconds: number }) {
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
        await quickPick.executeCommand('Debug: Take Performance Profile', {
          pressKeyOnce: true,
          stayVisible: true,
        })
        await quickPick.select('CPU Profile', true)
        await page.waitForIdle()
        await quickPick.select('Manual', false)
        await page.waitForIdle()
        await new Promise((r) => {
          setTimeout(r, seconds * 1000)
        })
        await quickPick.executeCommand('Debug: Stop Performance Profile', {
          pressKeyOnce: true,
          stayVisible: false,
        })
        await page.waitForIdle()
        const decoration = page.locator('.monaco-editor .codelens-decoration', {})
        await expect(decoration).toBeVisible({
          timeout: 15_000,
        })
        await page.waitForIdle()
        await expect(decoration).toHaveText(/Self Time/)
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to take performance profile`)
      }
    },
    async waitForDebugConsoleOutput({ output: _output }: { output: string }) {
      try {
        await page.waitForIdle()
        const repl = page.locator('.repl')
        await expect(repl).toBeVisible()
        await page.waitForIdle()
        const row = page.locator('.monaco-list-row[aria-label^="x = 1"]')
        await expect(row).toBeVisible()
        await page.waitForIdle()
      } catch (error) {
        throw new VError(error, `Failed to wait for debug console output`)
      }
    },
    async waitForPaused({
      callStackSize,
      file,
      hasCallStack = true,
      line,
    }: {
      callStackSize?: number
      file: string
      hasCallStack?: boolean
      line: number
    }) {
      await page.waitForIdle()
      const continueButton = page.locator('.debug-toolbar .codicon-debug-continue')
      await expect(continueButton).toBeVisible({ timeout: 45_000 })
      await page.waitForIdle()
      if (!hasCallStack) {
        // TODO maybe check some other things
        return
      }
      const pausedStackFrame = page.locator('.debug-top-stack-frame-column')
      await expect(pausedStackFrame).toBeVisible()
      await page.waitForIdle()
      const debugCallStack = page.locator('.debug-call-stack')
      await expect(debugCallStack).toBeVisible()
      await page.waitForIdle()
      const sessionLabel = debugCallStack.locator('.state.label')
      await expect(sessionLabel).toBeVisible()
      await expect(sessionLabel).toHaveText(/Paused/)
      await page.waitForIdle()
      // The session row can remain selected after the debugger pauses.
      const stackFrame = page.locator('.debug-call-stack .monaco-list-row:has(.stack-frame)').first()
      await expect(stackFrame).toBeVisible()
      await expect(stackFrame).toHaveAttribute('aria-label', getStackFrameLabelPattern(file, line))
      if (callStackSize) {
        await expect(stackFrame).toHaveAttribute(`aria-setsize`, `${callStackSize}`)
      }
      await page.waitForIdle()
      const cursor = page.locator('.part.editor .monaco-editor .cursor')
      await expect(cursor).toBeVisible()
      if (line === 4) {
        // TODO compute this dynamically
        await expect(cursor).toHaveCss('top', '57px')
      }
      const editor = page.locator('.part.editor [role="textbox"][aria-roledescription="editor"]')
      await expect(editor).toBeFocused()
      await page.waitForIdle()
    },
    async waitForPausedOnException({ exception = false, file, line }: { exception?: boolean; file: string; line: number }) {
      await page.waitForIdle()
      const continueButton = page.locator('.debug-toolbar .codicon-debug-continue')
      await expect(continueButton).toBeVisible({ timeout: 45_000 })
      await page.waitForIdle()
      const pausedStackFrame = page.locator('.debug-top-stack-frame-column')
      await expect(pausedStackFrame).toBeVisible()
      await page.waitForIdle()
      const debugCallStack = page.locator('.debug-call-stack')
      await expect(debugCallStack).toBeVisible()
      await page.waitForIdle()
      const sessionLabel = debugCallStack.locator('.state.label')
      await expect(sessionLabel).toBeVisible()
      await expect(sessionLabel).toHaveText(/Paused/)
      await page.waitForIdle()
      const stackFrame = page.locator('.debug-call-stack .monaco-list-row:has(.stack-frame)').first()
      await expect(stackFrame).toBeVisible()
      await expect(stackFrame).toHaveAttribute('aria-label', `Stack Frame <anonymous>, line ${line}, ${file}`)
      await page.waitForIdle()
      if (exception) {
        const widget = page.locator('.exception-widget')
        await expect(widget).toBeVisible()
        await page.waitForIdle()
        await expect(widget).toBeFocused()
      } else {
        const cursor = page.locator('.part.editor .monaco-editor .cursor')
        await expect(cursor).toBeVisible()
        const editor = page.locator('.part.editor [role="textbox"][aria-roledescription="editor"]')
        await expect(editor).toBeFocused()
      }
      await page.waitForIdle()
    },
  }
}
