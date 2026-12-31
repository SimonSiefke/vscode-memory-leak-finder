import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat Progress Task',
    path: 'packages/e2e/fixtures/sample.chat-progress-task',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Progress Task: Run')
  await Notification.shouldHaveItem('Chat Progress Task: complete')
  await Notification.closeAll({ force: true })
}
