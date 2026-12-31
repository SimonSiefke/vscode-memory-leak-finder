import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-rich-outputs' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Rich Outputs',
    path: 'packages/e2e/fixtures/sample.notebook-rich-outputs',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Rich Outputs: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Rich Outputs: Add Cell')
  await Notebook.shouldHaveOutput('output 1')
}

export const run = async ({ View }: TestContext): Promise<void> => {
  // The open outputs are shown with the colors of the new theme.
  await View.toggleTheme('light')
  await View.toggleTheme('dark')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
