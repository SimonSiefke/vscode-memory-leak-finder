import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat Output Renders',
    path: 'packages/e2e/fixtures/sample.chat-new-chat-while-output-renders',
  })
  await Notification.shouldHaveItem('Chat Output Renders: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Output Renders: Run')
  await Notification.shouldHaveItem('Chat Output Renders: complete')
  await Notification.closeAll({ force: true })
}
