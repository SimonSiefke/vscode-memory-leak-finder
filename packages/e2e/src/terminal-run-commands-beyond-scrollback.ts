import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Workspace.setFiles([])
  await Editor.closeAll()
  await SideBar.hide()
  await Workspace.updateWorkspaceSettings({
    // a neutral prompt, so that the output is the same on every machine
    'terminal.integrated.env.linux': { PS1: '$ ' },
    // the prompt is only in the DOM without gpu acceleration
    'terminal.integrated.gpuAcceleration': 'off',
    'terminal.integrated.scrollback': 10,
    'terminal.integrated.shellIntegration.enabled': false,
  })
  await Terminal.show({
    waitForReady: true,
  })
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  // the output is longer than the scrollback, so the line of the command is removed
  await Terminal.execute('seq 101 200')
  await Terminal.shouldContainText('200')
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
