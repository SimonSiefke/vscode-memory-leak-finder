import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Explorer, Notebook, Workspace }: TestContext): Promise<void> => {
  const notebook = {
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: ['# test'],
      },
    ],
    metadata: {},
    nbformat: 4,
    nbformat_minor: 2,
  }
  await Workspace.setFiles([
    {
      content: JSON.stringify({ 'notebook.lineNumbers': 'off' }),
      name: '.vscode/settings.json',
    },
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
  await Notebook.editMarkdownCell()
}

export const run = async ({ Notebook, Workspace }: TestContext): Promise<void> => {
  for (const lineNumbers of ['on', 'off'] as const) {
    await Workspace.writeFile('.vscode/settings.json', JSON.stringify({ 'notebook.lineNumbers': lineNumbers }))
    await Notebook.shouldHaveLineNumbers(lineNumbers === 'on')
  }
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
