import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat Mermaid Diagram',
    path: 'packages/e2e/fixtures/sample.chat-mermaid-diagram-and-new-chat',
  })
  await Notification.waitForItem('Chat Mermaid Diagram: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Chat Mermaid Diagram: Run')
  await Notification.waitForItem('Chat Mermaid Diagram: complete')
  await Notification.closeAll({ force: true })
}
