import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-cell-error' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Cell Error',
    path: 'packages/e2e/fixtures/sample.notebook-cell-error-delete',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Cell Error: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Cell Error: Run Failing Cell')
  await Notebook.shouldHaveCellExecutionState({ index: 1, state: 'error' })
  await QuickPick.executeCommand('Notebook Cell Error: Delete Failing Cell')
  await Notebook.shouldHaveCellCount(1)
}
