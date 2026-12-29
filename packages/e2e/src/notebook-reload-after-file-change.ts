import type { TestContext } from '../types.ts'

export const skip = 1

const fileName = 'reload.ipynb'

const getContent = (text: string): string => {
  const notebook = {
    cells: [
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [text],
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

export const setup = async ({ Editor, Explorer, Notebook, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: getContent('first'),
      name: fileName,
    },
  ])
  await Workspace.updateWorkspaceSettings({
    'workbench.editorAssociations': {
      '*.ipynb': 'jupyter-notebook',
    },
  })
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem(fileName)
  await Explorer.openItem(fileName)
  await Notebook.shouldHaveCellCount(1)
  await Notebook.shouldHaveCellText({ index: 0, text: 'first' })
}

export const run = async ({ Notebook, Workspace }: TestContext): Promise<void> => {
  // Another program changes the file, so the open notebook is loaded again.
  await Workspace.writeFile(fileName, getContent('second'))
  await Notebook.shouldHaveCellText({ index: 0, text: 'second' })
  await Workspace.writeFile(fileName, getContent('first'))
  await Notebook.shouldHaveCellText({ index: 0, text: 'first' })
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.updateWorkspaceSettings({ 'workbench.editorAssociations': undefined })
}
