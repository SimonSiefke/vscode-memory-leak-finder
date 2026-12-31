import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat New Session',
    path: 'packages/e2e/fixtures/sample.chat-new-session',
  })
  await StatusBar.item('memory-leak-fixtures.chat-new-session.ready').shouldHaveText('chat ready', { timeout: 60_000 })
  await QuickPick.waitForCommand('Chat: New Sample Agent Session', 60_000)
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.openViaCommand('Chat: New Sample Agent Session', 'Sample Agent')
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
