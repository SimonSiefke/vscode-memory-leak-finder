import type { TestContext } from '../types.ts'

export const skip = 1

const showView = async ({ Notification, QuickPick }: Pick<TestContext, 'Notification' | 'QuickPick'>): Promise<void> => {
  await QuickPick.executeCommand('Webview View Host Restart: Show View')
  await Notification.shouldHaveItem('Webview View Host Restart: view is shown')
  await Notification.closeAll({ force: true })
}

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Extensions.addIfMissing({
    expectedName: 'Webview View Host Restart',
    path: 'packages/e2e/fixtures/sample.webview-view-host-restart',
  })
  await showView({ Notification, QuickPick })
}

export const run = async ({ Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Extensions.restart()
  await showView({ Notification, QuickPick })
}

export const teardown = async ({ Editor, Notification }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
}
