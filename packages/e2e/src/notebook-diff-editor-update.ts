import type { TestContext } from '../types.ts'

export const skip = 1

const getNotebook = (...sources: readonly string[]): string => {
  const notebook = {
    cells: sources.map((source) => ({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: [source],
    })),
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

export const setup = async ({ DiffEditor, Editor, Explorer, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: JSON.stringify({ 'notebook.diff.ignoreMetadata': true }, null, 2),
      name: '.vscode/settings.json',
    },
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
  await DiffEditor.openNotebook({
    file1: 'notebook-1.ipynb',
    file2: 'notebook-2.ipynb',
  })
  await DiffEditor.expectModified('b')
  // the diff is only computed again while another editor group is active
  await QuickPick.executeCommand('View: New Editor Group to the Right')
}

export const run = async ({ DiffEditor, Workspace }: TestContext): Promise<void> => {
  await Workspace.writeFile('notebook-2.ipynb', getNotebook('b', 'c'))
  await DiffEditor.shouldHaveNotebookItemCount(2)
  await Workspace.writeFile('notebook-2.ipynb', getNotebook('b'))
  await DiffEditor.shouldHaveNotebookItemCount(1)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
