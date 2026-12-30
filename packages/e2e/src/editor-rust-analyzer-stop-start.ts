import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, Hover, QuickPick } = context
  await Editor.open('main.rs')
  try {
    await RustDevelopment.waitForInlayHint(context, ': Invoice')
    await QuickPick.executeCommand('rust-analyzer: Stop server')
    await RustDevelopment.waitForNoInlayHints(context)
    await QuickPick.executeCommand('rust-analyzer: Start server')
    await RustDevelopment.waitForReady(context)
    // Reopen the editor so that it requests inlay hints from the new server.
    await Editor.closeAll()
    await Editor.open('main.rs')
    await RustDevelopment.waitForInlayHint(context, ': Invoice')
    await Editor.setCursor(5, 28)
    await Editor.hover(/pub fn subtotal\(&self\) -> u32/)
    await Hover.hide()
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
