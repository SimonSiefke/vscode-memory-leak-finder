import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, QuickPick } = context
  await Editor.open('main.rs')
  try {
    await Editor.setCursor(7, 7)
    await QuickPick.executeCommand('rust-analyzer: Expand macro recursively at caret')
    await RustDevelopment.waitForEditorText(context, 'Recursive expansion of println! macro')
    await RustDevelopment.waitForEditorText(context, 'std::io::_print')
  } finally {
    await Editor.closeAllEditorGroups()
  }
}

export const teardown = RustDevelopment.teardown
