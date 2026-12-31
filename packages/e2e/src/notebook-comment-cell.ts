import type { TestContext } from '../types.ts'

export const skip = 1

const notebook = {
  cells: [{ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['value = 1\nother = 2'] }],
  metadata: { language_info: { name: 'python' } },
  nbformat: 4,
  nbformat_minor: 2,
}

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: JSON.stringify(notebook, null, 2) + '\n', name: 'file.ipynb' }])
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('file.ipynb')
  await Editor.waitForNoteBookReady()
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook: Comment Selected Cells')
  await Notebook.shouldHaveCellText({ index: 0, text: '# value = 1' })
  await QuickPick.executeCommand('Notebook: Comment Selected Cells')
  await Notebook.shouldHaveCellText({ index: 0, text: 'value = 1' })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.revertAndClose()
}
