import type { TestContext } from '../types.ts'

export const skip = 1

const getNotebook = (value: number): string => {
  const notebook = {
    cells: [1].map((index) => ({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: [`cell_${index} = ${value}`],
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

export const setup = async ({ DiffEditor, Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: getNotebook(1),
      name: 'notebook-1.ipynb',
    },
    {
      content: getNotebook(2),
      name: 'notebook-2.ipynb',
    },
    {
      content: '{ "notebook.diff.experimental.toggleInline": true }\n',
      name: '.vscode/settings.json',
    },
  ])
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('notebook-1.ipynb')
  await Explorer.shouldHaveItem('notebook-2.ipynb')
  await DiffEditor.open({
    cell1Content: '',
    cell2Content: '',
    file1: 'notebook-1.ipynb',
    file2: 'notebook-2.ipynb',
  })
}

export const run = async ({ DiffEditor }: TestContext): Promise<void> => {
  await DiffEditor.toggleInlineNotebookView({ inline: true })
  await DiffEditor.toggleInlineNotebookView({ inline: false })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
