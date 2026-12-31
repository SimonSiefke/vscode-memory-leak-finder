import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    { content: 'first file', name: 'a.txt' },
    { content: 'second file', name: 'b.txt' },
  ])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Chat Context',
    path: 'packages/e2e/fixtures/sample.chat-tab-and-workspace-context',
  })
  await Notification.waitForItem('Chat Context: ready')
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Context: Run')
  await Notification.waitForItem('Chat Context: complete')
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
