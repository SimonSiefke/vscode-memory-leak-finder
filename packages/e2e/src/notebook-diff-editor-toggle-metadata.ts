import type { TestContext } from '../types.ts'

export const skip = 1

const getNotebook = (cellContent: string, version: number): string => {
  const notebook = {
    cells: [
      {
        cell_type: 'code',
        metadata: { tags: [`version-${version}`] },
        source: [cellContent],
      },
    ],
    metadata: {
      custom: { version },
      language_info: {
        name: 'python',
      },
    },
    nbformat: 4,
    nbformat_minor: 2,
  }
  return JSON.stringify(notebook, null, 2) + '\n'
}

export const setup = async ({ DiffEditor, Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: getNotebook('a', 1),
      name: 'notebook-1.ipynb',
    },
    {
      content: getNotebook('a', 2),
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
}

export const run = async ({ DiffEditor }: TestContext): Promise<void> => {
  await DiffEditor.setNotebookMetadataExpanded(false)
  await DiffEditor.setNotebookMetadataExpanded(true)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
