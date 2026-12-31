import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Extensions.add({
    expectedName: 'Notebook Failed Cell',
    path: 'packages/e2e/fixtures/sample.notebook-failed-cell-close',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Editor, Notebook, QuickPick }: TestContext): Promise<void> => {
  // Every run uses a new notebook, the cell always fails.
  await QuickPick.executeCommand('Notebook Failed Cell: Run In New Notebook')
  await Notebook.shouldHaveCellExecutionState({ index: 0, state: 'error' })
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
