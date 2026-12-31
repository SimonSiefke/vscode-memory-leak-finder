import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Open Documents',
    path: 'packages/e2e/fixtures/sample.extension-open-documents-and-restart',
  })
}

export const run = async ({ Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Open Documents: Open Two Files')
  await Notification.shouldHaveItem('Open Documents: two files are open')
  await Notification.closeAll({ force: true })
  await Extensions.restart()
  await QuickPick.executeCommand('Open Documents: Check Extension Host')
  await Notification.shouldHaveItem('Open Documents: new extension host')
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
