import type { TestContext } from '../types.ts'

export const skip = 1

const registerAll = async ({ Notification, QuickPick }: Pick<TestContext, 'Notification' | 'QuickPick'>): Promise<void> => {
  await QuickPick.executeCommand('Many Registrations: Register All')
  await Notification.shouldHaveItem('Many Registrations: done in new host')
  await Notification.closeAll({ force: true })
}

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Many Registrations',
    path: 'packages/e2e/fixtures/sample.extension-many-registrations-and-restart',
  })
  await registerAll({ Notification, QuickPick })
}

export const run = async ({ Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Extensions.restart()
  await registerAll({ Notification, QuickPick })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
