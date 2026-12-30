import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = async (context: TestContext): Promise<void> => {
  await RustDevelopment.setup(context, { debug: true })
  await context.RunAndDebug.removeAllBreakpoints()
}

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, RunAndDebug } = context
  await Editor.open('main.rs')
  await Editor.setBreakpoint(5)
  try {
    await RustDevelopment.clickCodeLens(context, RustDevelopment.codeLens.debug, { debug: true })
    await RunAndDebug.waitForPaused({ file: 'main.rs', line: 5, hasCallStack: false })
  } finally {
    await RustDevelopment.stopDebugging(context)
    await RunAndDebug.removeAllBreakpoints()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
