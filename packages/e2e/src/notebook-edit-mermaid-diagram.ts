import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Explorer, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  const notebook = {
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: ['```mermaid\n', 'graph TD\n', 'A --> B\n', '```'],
      },
    ],
    metadata: {},
    nbformat: 4,
    nbformat_minor: 2,
  }
  await Workspace.setFiles([
    {
      content: JSON.stringify(notebook, null, 2) + '\n',
      name: 'file.ipynb',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('file.ipynb')
  await Editor.open('file.ipynb')
  await SideBar.hide()
  // Escape would close the notification about disabled extensions instead of leaving the cell
  await Notification.closeAll()
}

export const run = async ({ Editor, Notebook }: TestContext): Promise<void> => {
  await Notebook.editMarkdownCell()
  // the end of the line above the closing fence, so that the text of the diagram changes
  await Editor.press('Control+End')
  await Editor.press('ArrowUp')
  await Editor.press('End')
  await Editor.type('a')
  await Notebook.leaveMarkdownCellEditor()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
