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
    expectedName: 'Chat Subagents',
    path: 'packages/e2e/fixtures/sample.chat-subagents-and-new-chat',
  })
  await Notification.waitForItem('Chat Subagents: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Subagents: Run')
  await Notification.waitForItem('Chat Subagents: complete')
  await Notification.closeAll({ force: true })
}
