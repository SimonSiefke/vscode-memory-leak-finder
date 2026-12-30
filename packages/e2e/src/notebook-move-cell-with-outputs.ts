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
  await Notebook.focusCell(1)
  await Notebook.leaveCellEditor()
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  // The outputs move together with their cell.
  await QuickPick.executeCommand('Notebook: Move Cell Up')
  await StatusBar.item('notebook.activeCellStatus').shouldHaveText('Cell 1 of 2', { timeout: 5000 })
  await QuickPick.executeCommand('Notebook: Move Cell Down')
  await StatusBar.item('notebook.activeCellStatus').shouldHaveText('Cell 2 of 2', { timeout: 5000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
