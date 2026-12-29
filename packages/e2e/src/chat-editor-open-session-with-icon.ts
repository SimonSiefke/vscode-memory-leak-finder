import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Chat Session Icon',
    path: 'packages/e2e/fixtures/sample.chat-session-icon',
  })
  await QuickPick.waitForCommand('Chat: New Image Icon Session', 60_000)
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.openViaCommand('Chat: New Image Icon Session', 'Image Icon')
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
