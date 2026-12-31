import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'first(a)\nsecond.line\n', name: 'file.txt' },
    { content: 'text\n', name: 'save.txt' },
    { content: 'text\n', name: 'file.apierrors' },
    { content: '\n', name: 'file.apierrorsnb' },
    { content: '\n', name: 'file.apierrorsrun' },
  ])
  await Extensions.add({
    expectedName: 'Api Errors',
    path: 'packages/e2e/fixtures/sample.extension-api-errors-and-cancel',
  })
  await Notification.shouldHaveItem('Api Errors: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Api Errors: Run')
  await Notification.waitForItem('Api Errors: complete')
  await Notification.closeAll({ force: true })
}
