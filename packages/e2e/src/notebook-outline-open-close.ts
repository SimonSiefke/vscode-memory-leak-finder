import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Outline, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-cell-symbols' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Cell Symbols',
    path: 'packages/e2e/fixtures/sample.notebook-cell-symbols',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Cell Symbols: Show Ready Message')
  await Notification.waitForItem('Notebook cell symbols are ready')
  await Notification.closeAll({ force: true })
  await Outline.focus()
}

export const run = async ({ Editor, Outline, QuickPick }: TestContext): Promise<void> => {
  // Go to Symbol loads the symbols of the code cells, the outline shows them too.
  await QuickPick.openFile('notebook.vmlf-cell-symbols')
  await Outline.shouldHaveNotebookSymbols(['cell'])
  await QuickPick.showPicker('Go to Symbol in Editor...', ' first symbol')
  await QuickPick.hide()
  await Outline.shouldHaveNotebookSymbols(['cell', 'first symbol', 'second symbol'])
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
