import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  await Extensions.add({
    expectedName: 'Debug Start And End',
    path: 'packages/e2e/fixtures/sample.debug-start-and-end',
  })
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Debug Start And End: Run')
  await Notification.shouldHaveItem('Debug Start And End: both sessions ended')
  await Notification.closeAll({ force: true })
}
