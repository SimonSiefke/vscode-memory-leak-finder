import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, QuickPick } = context
  try {
    await QuickPick.executeCommand('Go to Symbol in Workspace...', { stayVisible: true })
    await QuickPick.type('apply_discount')
    await QuickPick.select('apply_discount')
    await RustDevelopment.waitForActiveTab(context, 'pricing.rs')
    await Editor.shouldHaveActiveLineNumber(1)
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
