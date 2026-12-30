import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'const a = 1\n', name: 'file.js' }])
  // draw every part instead of folding the finished ones
  await Workspace.updateWorkspaceSettings({ 'chat.agent.collapseCompletedResponses': false, 'chat.agent.thinking.terminalTools': false })
  await Extensions.add({
    expectedName: 'Chat Many Parts',
    path: 'packages/e2e/fixtures/sample.chat-many-response-parts',
  })
  await Notification.shouldHaveItem('Chat Many Parts: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Many Parts: Run')
  await Notification.waitForItem('Chat Many Parts: complete')
  await Notification.closeAll({ force: true })
}
