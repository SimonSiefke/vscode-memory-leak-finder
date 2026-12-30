import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({
  Editor,
  Extensions,
  Notebook,
  Notification,
  QuickPick,
  SideBar,
  StatusBar,
  Workspace,
}: TestContext): Promise<void> => {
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
  await Notebook.focusCell(0)
  await Notebook.leaveCellEditor()
  // New cells are inserted below the first cell, so their outputs are visible when they are created.
  for (const count of [3, 4]) {
    await QuickPick.executeCommand('Notebook Rich Outputs: Add Cell')
    await StatusBar.item('notebook.activeCellStatus').shouldHaveText(`Cell 1 of ${count}`, { timeout: 5000 })
    await Notebook.shouldHaveCellExecutionState({ index: 1, state: 'success' })
  }
}

export const run = async ({ Notebook }: TestContext): Promise<void> => {
  await Notebook.scrollFirstCellOutOfView()
  await Notebook.scrollFirstCellIntoView()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
