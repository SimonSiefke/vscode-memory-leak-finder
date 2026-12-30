import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'const a = 0\nconst b = 1\n', name: 'file.js' },
    {
      content: JSON.stringify({
        cells: [
          { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: ['print(0)'] },
          { cell_type: 'markdown', metadata: {}, source: ['# Title'] },
        ],
        metadata: { language_info: { name: 'python' } },
        nbformat: 4,
        nbformat_minor: 5,
      }),
      name: 'notebook.ipynb',
    },
  ])
  await Workspace.updateWorkspaceSettings({
    'chat.editing.confirmEditRequestRetry': false,
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
  })
  await Extensions.add({
    expectedName: 'Chat Edits',
    path: 'packages/e2e/fixtures/sample.chat-more-commands',
  })
  await Notification.shouldHaveItem('Chat Edits: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Edits: Run')
  await Notification.waitForItem('Chat Edits: complete')
  await Notification.closeAll({ force: true })
}
