import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'first line\nsecond line\n', name: 'a.txt' },
    { content: 'first line\nother line\n', name: 'b.txt' },
  ])
  // zen mode would switch to full screen, which needs a window manager; the trash needs a desktop
  await Workspace.updateWorkspaceSettings({ 'files.enableTrash': false, 'window.dialogStyle': 'custom', 'zenMode.fullScreen': false })
  await Extensions.add({
    expectedName: 'Services Use',
    path: 'packages/e2e/fixtures/sample.workbench-services-use-and-reset',
  })
  await Notification.shouldHaveItem('Services Use: ready')
  await Editor.closeAll()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Services Use: Run')
  await Notification.waitForItem('Services Use: complete')
  await Notification.closeAll({ force: true })
}
