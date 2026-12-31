import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'const value = 1\nconsole.log(value)\n', name: 'file.js' }])
  await Workspace.updateWorkspaceSettings({
    // system notifications stay open until the window gets the focus and hold the chat until then
    'chat.notifyWindowOnResponseReceived': 'off',
  })
  await Extensions.add({
    expectedName: 'Chat Core Tools',
    path: 'packages/e2e/fixtures/sample.chat-core-tools',
  })
  await Notification.shouldHaveItem('Chat Core Tools: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Core Tools: Run')
  await Notification.waitForItem('Chat Core Tools: complete')
  await Notification.closeAll({ force: true })
}
