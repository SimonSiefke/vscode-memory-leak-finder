import type { TestContext } from '../types.ts'

export const skip = 1

const createCell = (type: string, content: string) => ({
  cell_type: type,
  metadata: {},
  source: [content],
})

// the fixture edits the first two cells
const notebook = {
  cells: [
    createCell('code', 'first = 1'),
    createCell('markdown', 'second'),
    ...Array.from({ length: 1 }, (_, index) => createCell('code', `value = ${index}`)),
  ],
  metadata: {
    language_info: {
      name: 'python',
    },
  },
  nbformat: 4,
  nbformat_minor: 2,
}

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: JSON.stringify(notebook, null, 2) + '\n',
      name: 'test.ipynb',
    },
  ])
  await Extensions.add({
    expectedName: 'Chat Pending Edits',
    path: 'packages/e2e/fixtures/sample.chat-pending-edits',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await SideBar.hide()
  await Editor.open('test.ipynb')
  // the edits stay undecided during the whole test
  await QuickPick.executeCommand('Chat Pending Edits: Run')
  await Notification.shouldHaveItem('Chat Pending Edits: complete')
  await Notification.closeAll({ force: true })
  await Editor.shouldHavePendingChatEdits()
  await Notebook.focusCell(0)
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.type('a')
  await new Promise((resolve) => setTimeout(resolve, 500))
  await Editor.deleteCharactersLeft({ count: 1 })
  await new Promise((resolve) => setTimeout(resolve, 500))
}
