import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Extensions.add({
    expectedName: 'Debug Failed Launch',
    path: 'packages/e2e/fixtures/sample.debug-failed-launch',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Debug Failed Launch: Run')
  await Notification.shouldHaveItem('Debug Failed Launch: program not found')
  await Notification.closeAll({ force: true })
}
