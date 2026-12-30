import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: '', name: 'notebook.vmlf-cell-outputs' },
    { content: 'b', name: 'b.txt' },
  ])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Cell Outputs',
    path: 'packages/e2e/fixtures/sample.notebook-run-cell-outputs',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Cell Outputs: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
  await Editor.open('b.txt')
}

export const run = async ({ Editor, Notebook }: TestContext): Promise<void> => {
  await Editor.switchToTab('notebook.vmlf-cell-outputs')
  await Notebook.shouldHaveCellCount(1)
  await Editor.switchToTab('b.txt')
  await Editor.shouldHaveText('b')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
