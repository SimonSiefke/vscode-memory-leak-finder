import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'const a = 1\n', name: 'file.js' }])
  await Extensions.add({
    expectedName: 'Chat Pickers',
    path: 'packages/e2e/fixtures/sample.chat-open-and-close-pickers',
  })
  await Notification.shouldHaveItem('Chat Pickers: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Pickers: Run')
  await Notification.waitForItem('Chat Pickers: complete')
  await Notification.closeAll({ force: true })
}
