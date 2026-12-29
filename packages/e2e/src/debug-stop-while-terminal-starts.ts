import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Debug Stop While Terminal Starts',
    path: 'packages/e2e/fixtures/sample.debug-stop-while-terminal-starts',
  })
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Debug Stop While Terminal Starts: Setup')
  await Notification.shouldHaveItem('Debug Stop While Terminal Starts: setup complete')
  await Notification.closeAll({ force: true })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  // The debug session ends before the shell in its terminal is ready.
  await QuickPick.executeCommand('Debug Stop While Terminal Starts: Run')
  await Notification.shouldHaveItem('Debug Stop While Terminal Starts: run complete')
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
