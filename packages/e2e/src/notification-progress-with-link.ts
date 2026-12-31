import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Progress Message Link',
    path: 'packages/e2e/fixtures/sample.progress-message-link',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Progress Message Link: Start')
  await Notification.shouldHaveMessage('Setting up tools (Show Log): starting')
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Progress Message Link: Download')
  await Notification.shouldHaveMessage('Setting up tools (Show Log): downloading')
  await QuickPick.executeCommand('Progress Message Link: Install')
  await Notification.shouldHaveMessage('Setting up tools (Show Log): installing')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
