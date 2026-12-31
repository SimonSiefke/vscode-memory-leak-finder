import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'const a = 1\n', name: 'file.js' }])
  await Workspace.updateWorkspaceSettings({
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
  })
  await Extensions.add({
    expectedName: 'Chat Attachments',
    path: 'packages/e2e/fixtures/sample.chat-send-file-and-image-attachment',
  })
  await Notification.shouldHaveItem('Chat Attachments: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Attachments: Send')
  await Notification.waitForItem('Chat Attachments: complete')
  await Notification.closeAll({ force: true })
}
