import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
  await Workspace.setFiles([
    { content: 'custom', name: 'file.in-use-custom' },
    { content: '', name: 'file.in-use-notebook' },
  ])
  await Extensions.addIfMissing({
    expectedName: 'Editors And Views In Use',
    path: 'packages/e2e/fixtures/sample.extension-editors-and-views-in-use-and-restart',
  })
}

export const run = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Editors And Views In Use: Start All')
  await Notification.shouldHaveItem('Editors In Use: started in new host')
  await Notification.closeAll({ force: true })
  await Extensions.restart()
  await QuickPick.executeCommand('Terminal: Kill All Terminals')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor, Notification, Workspace }: TestContext): Promise<void> => {
  await Notification.closeAll({ force: true })
  await Editor.closeAll()
  await Workspace.setFiles([])
}
