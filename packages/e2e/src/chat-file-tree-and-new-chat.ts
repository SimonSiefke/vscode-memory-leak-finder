import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  // keep the finished answer unfolded, so that the file tree stays visible
  await Workspace.updateWorkspaceSettings({ 'chat.agent.collapseCompletedResponses': false })
  await Extensions.add({
    expectedName: 'Chat File Tree',
    path: 'packages/e2e/fixtures/sample.chat-file-tree-and-new-chat',
  })
  await Notification.shouldHaveItem('Chat File Tree: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat File Tree: Run')
  await Notification.waitForItem('Chat File Tree: complete')
  await Notification.closeAll({ force: true })
}
