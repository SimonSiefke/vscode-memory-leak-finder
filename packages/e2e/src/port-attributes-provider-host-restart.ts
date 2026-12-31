import type { TestContext } from '../types.ts'

export const skip = 1

const registerProvider = async ({ Notification, QuickPick }: Pick<TestContext, 'Notification' | 'QuickPick'>): Promise<void> => {
  await QuickPick.executeCommand('Port Attributes Restart: Register Provider')
  await Notification.shouldHaveItem('Port Attributes Restart: provider in new host')
  await Notification.closeAll({ force: true })
}

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Port Attributes Restart',
    path: 'packages/e2e/fixtures/sample.port-attributes-provider-host-restart',
  })
  await registerProvider({ Notification, QuickPick })
}

export const run = async ({ Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Extensions.restart()
  await registerProvider({ Notification, QuickPick })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
