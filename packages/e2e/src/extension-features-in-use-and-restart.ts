import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Features In Use',
    path: 'packages/e2e/fixtures/sample.extension-features-in-use-and-restart',
  })
}

export const run = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Features In Use: Start All')
  await Notification.shouldHaveItem('Features In Use: started in new host')
  await Notification.closeAll({ force: true })
  await Extensions.restart()
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
