import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Workspace.setFiles([])
  // a neutral prompt, so that the output is the same on every machine
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.env.linux': { PS1: '$ ' } })
  await Editor.closeAll()
  await SideBar.hide()
  await Terminal.show({
    waitForReady: true,
  })
  await Terminal.execute('echo https://example.com/one https://example.com/two')
  await Terminal.shouldContainText('https://example.com/two')
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Terminal: Open Detected Link...', { stayVisible: true })
  await QuickPick.focusNext()
  await QuickPick.focusPrevious()
  await QuickPick.hide()
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
