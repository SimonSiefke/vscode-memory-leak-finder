import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Extension Host Restart',
    path: 'packages/e2e/fixtures/sample.extension-host-restart',
  })
  await QuickPick.executeCommand('Extension Host Restart: Check')
  await Notification.shouldHaveItem('Extension Host Restart: new host')
  await Notification.closeAll({ force: true })
}

export const run = async ({ Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Extensions.restart()
  await QuickPick.executeCommand('Extension Host Restart: Check')
  await Notification.shouldHaveItem('Extension Host Restart: new host')
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
