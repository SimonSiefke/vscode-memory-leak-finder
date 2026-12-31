import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
  // a neutral prompt, so that the output is the same on every machine
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.env.linux': { PS1: '$ ' } })
  await Extensions.add({
    expectedName: 'Terminal Inline Chat Answer',
    path: 'packages/e2e/fixtures/sample.terminal-inline-chat-answer',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await QuickPick.executeCommand('Terminal Inline Chat Answer: Check')
  await Notification.waitForItem('Terminal Inline Chat Answer: ready')
  await Notification.closeAll({ force: true })
  await Terminal.killAll()
}

export const run = async ({ Terminal, TerminalInlineChat }: TestContext): Promise<void> => {
  await Terminal.show({
    waitForReady: true,
  })
  await TerminalInlineChat.openAndFocus()
  await TerminalInlineChat.hide()
  await Terminal.killAll()
}
