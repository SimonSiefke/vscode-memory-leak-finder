import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Extensions.add({
    expectedName: 'Notebook Variables View',
    path: 'packages/e2e/fixtures/sample.notebook-variables-view',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Variables View: Setup')
  await Notebook.shouldHaveKernel('Variables Fixture Kernel')
  await QuickPick.executeCommand('Notebook Variables View: Show')
  await Notebook.shouldHaveVariable('alpha')
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Variables View: Hide')
  await Notebook.shouldHaveNoVariables()
  await QuickPick.executeCommand('Notebook Variables View: Show')
  await Notebook.shouldHaveVariable('alpha')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  // the untitled notebook has unsaved changes
  await Editor.revertAndClose()
}
