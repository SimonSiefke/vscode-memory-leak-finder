import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Api Use',
    path: 'packages/e2e/fixtures/sample.extension-api-use-and-dispose',
  })
  await Notification.shouldHaveItem('Api Use: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Api Use: Run')
  await Notification.waitForItem('Api Use: complete')
  await Notification.closeAll({ force: true })
}
