import type { TestContext } from '../types.ts'

export const skip = 1

const notebook = {
  cells: [1, 2, 3].map((value) => ({
    cell_type: 'code',
    execution_count: null,
    metadata: {},
    outputs: [],
    source: [`value = ${value}`],
  })),
  metadata: {
    language_info: {
      name: 'python',
    },
  },
  nbformat: 4,
  nbformat_minor: 2,
}

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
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
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  // changes the editor settings, which updates the options of each cell editor
  await QuickPick.executeCommand('View: Toggle Minimap')
  await QuickPick.executeCommand('View: Toggle Minimap')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
