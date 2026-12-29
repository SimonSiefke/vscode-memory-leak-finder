import type { TestContext } from '../types.ts'

export const skip = 1

// The output metadata is only compared when the source of the cell is different.
const getNotebook = (source: string, version: number): string => {
  const notebook = {
    cells: [
      {
        cell_type: 'code',
        execution_count: 1,
        metadata: {},
        outputs: [
          {
            data: {
              'text/plain': ['abc'],
            },
            metadata: { version },
            output_type: 'display_data',
          },
        ],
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

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: getNotebook('a', 1),
      name: 'notebook-1.ipynb',
    },
    {
      content: getNotebook('b', 2),
      name: 'notebook-2.ipynb',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('notebook-1.ipynb')
  await Explorer.shouldHaveItem('notebook-2.ipynb')
}

export const run = async ({ DiffEditor, Editor }: TestContext): Promise<void> => {
  await DiffEditor.openNotebook({
    file1: 'notebook-1.ipynb',
    file2: 'notebook-2.ipynb',
  })
  await DiffEditor.shouldHaveNotebookOutputMetadata()
  await Editor.closeAll()
}
