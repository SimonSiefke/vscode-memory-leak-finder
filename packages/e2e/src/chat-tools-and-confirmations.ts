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
    expectedName: 'Chat Tools',
    path: 'packages/e2e/fixtures/sample.chat-tools-and-confirmations',
  })
  await Notification.shouldHaveItem('Chat Tools: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Tools: Run')
  await Notification.waitForItem('Chat Tools: complete')
  await Notification.closeAll({ force: true })
}
