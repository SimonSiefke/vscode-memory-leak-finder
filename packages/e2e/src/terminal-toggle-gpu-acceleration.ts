import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Workspace.setFiles([])
  await Editor.closeAll()
  await SideBar.hide()
  await Workspace.updateWorkspaceSettings({
    'terminal.integrated.enableImages': true,
    // a neutral prompt, so that the output is the same on every machine
    'terminal.integrated.env.linux': { PS1: '$ ' },
    // the prompt is only in the DOM without gpu acceleration
    'terminal.integrated.gpuAcceleration': 'off',
  })
  await Terminal.show({
    waitForReady: true,
  })
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.gpuAcceleration': 'on' })
  await Terminal.shouldUseGpuAcceleration(true)
}

export const run = async ({ Terminal, Workspace }: TestContext): Promise<void> => {
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.gpuAcceleration': 'off' })
  await Terminal.shouldUseGpuAcceleration(false)
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.gpuAcceleration': 'on' })
  await Terminal.shouldUseGpuAcceleration(true)
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
