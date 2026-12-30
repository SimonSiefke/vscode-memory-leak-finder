import type { TestContext } from '../types.ts'

export const skip = 1

const getNotebook = (source: string): string => {
  const notebook = {
    cells: [
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [source],
      },
    ],
    metadata: {
      language_info: {
        name: 'python',
      },
    },
    nbformat: 4,
    nbformat_minor: 2,
  }
  return JSON.stringify(notebook, null, 2) + '\n'
}

export const setup = async ({ DiffEditor, Editor, Explorer, Notebook, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: getNotebook('a'),
      name: 'notebook-1.ipynb',
    },
    {
      content: getNotebook('b'),
      name: 'notebook-2.ipynb',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('notebook-1.ipynb')
  await Explorer.shouldHaveItem('notebook-2.ipynb')
  await Editor.open('notebook-2.ipynb')
  await Notebook.shouldHaveCellCount(1)
  // after a diff was computed, the changes of the notebook are sent to the notebook worker
  await DiffEditor.openNotebook({
    file1: 'notebook-1.ipynb',
    file2: 'notebook-2.ipynb',
  })
  await DiffEditor.expectModified('b')
  await QuickPick.executeCommand('View: Close Editor')
  await Notebook.shouldHaveCellCount(1)
  await Notebook.focusCell(0)
  await QuickPick.executeCommand('Notebook: Insert Code Cell Below and Focus Container')
  await Notebook.shouldHaveCellCount(2)
}

export const run = async ({ Notebook }: TestContext): Promise<void> => {
  await Notebook.undo()
  await Notebook.shouldHaveCellCount(1)
  await Notebook.redo()
  await Notebook.shouldHaveCellCount(2)
}

export const teardown = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('View: Revert and Close Editor')
  await Editor.closeAll()
}
