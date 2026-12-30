import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, Workspace } = context
  await Editor.open('main.rs')
  try {
    await RustDevelopment.waitForInlayHint(context, ': Invoice')
    await RustDevelopment.waitForInlayHint(context, 'discount_percent:')
    await Workspace.updateWorkspaceSettings({ 'editor.inlayHints.enabled': 'off' })
    await RustDevelopment.waitForNoInlayHints(context)
    await Workspace.updateWorkspaceSettings({ 'editor.inlayHints.enabled': 'on' })
    await RustDevelopment.waitForInlayHint(context, ': Invoice')
    await RustDevelopment.waitForInlayHint(context, 'discount_percent:')
  } finally {
    await Workspace.updateWorkspaceSettings({ 'editor.inlayHints.enabled': 'on' })
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
