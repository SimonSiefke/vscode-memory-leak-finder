import type { TestContext } from '../types.ts'

export const skip = 1

const notebook = {
  cells: [
    {
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: ['value = 1\nother = 2'],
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

export const setup = async ({ Editor, Explorer, Notebook, Workspace }: TestContext): Promise<void> => {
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
  await Notebook.splitCell(0)
  await Workspace.setReadonly('file.ipynb', true)
}

export const run = async ({ Editor, Notification }: TestContext): Promise<void> => {
  // saving a read-only file shows an error notification
  await Editor.save()
  await Notification.closeAll()
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setReadonly('file.ipynb', false)
  await Editor.save()
  await Editor.closeAll()
}
