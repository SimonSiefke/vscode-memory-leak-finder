import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = async (context: TestContext): Promise<void> => {
  await RustDevelopment.setup(context, { debug: true })
  await context.RunAndDebug.removeAllBreakpoints()
}

export const run = async (context: TestContext): Promise<void> => {
  const { ActivityBar, Editor, RunAndDebug } = context
  await Editor.open('main.rs')
  await ActivityBar.showRunAndDebug()
  await Editor.setBreakpoint(5)
  try {
    await RunAndDebug.runAndWaitForPaused({
      debugLabel: 'Debug inventory',
      file: 'main.rs',
      hasCallStack: false,
      line: 5,
      viaIcon: true,
    })
    await RunAndDebug.step({
      file: 'main.rs',
      hasCallStack: false,
      line: 6,
    })
    await context.DebugConsole.show()
    await context.DebugConsole.clear()
    await context.DebugConsole.evaluate({ expression: 'subtotal', expectedResult: { message: '50' }, hasSuggest: false })
    await context.DebugConsole.clear()
    await context.DebugConsole.hide()
  } finally {
    await RustDevelopment.stopDebugging(context)
    await RunAndDebug.removeAllBreakpoints()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
