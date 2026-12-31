import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Output Channel Create And Dispose',
    path: 'packages/e2e/fixtures/sample.output-channel-create-and-dispose',
  })
  await QuickPick.waitForCommand('Output Channel Sample: Create And Dispose', 60_000)
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Output Channel Sample: Create And Dispose')
  await Notification.shouldHaveItem('Output Channel complete')
  await Notification.closeAll({ force: true })
}
