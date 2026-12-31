import type { TestContext } from '../types.ts'

export const skip = 1

// VS Code keeps a notebook that was opened by an extension for up to three minutes.
// Measure with --timeout-between 185000, so that memory is measured after that time.

export const setup = async ({ Editor, Extensions, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Notebook Untitled Content',
    path: 'packages/e2e/fixtures/sample.notebook-untitled-content',
  })
  await SideBar.hide()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Editor, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Untitled Content: Open')
  await Notification.shouldHaveItem('Notebook Untitled Content: open complete')
  await Notification.closeAll({ force: true })
  // The notebook has no unsaved changes, so it closes without a question.
  await Editor.closeAll()
}
