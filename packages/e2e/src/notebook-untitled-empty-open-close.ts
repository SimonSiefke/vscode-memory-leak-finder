import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Notebook Untitled Empty',
    path: 'packages/e2e/fixtures/sample.notebook-untitled-empty',
  })
  await SideBar.hide()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Editor, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Untitled Empty: Open')
  await Notification.shouldHaveItem('Notebook Untitled Empty: open complete')
  await Notification.closeAll({ force: true })
  // The notebook has no unsaved changes, so it closes without a question.
  await Editor.closeAll()
}
