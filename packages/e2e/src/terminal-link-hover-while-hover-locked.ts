import type { TestContext } from '../types.ts'

export const skip = 1

const firstLink = 'https://example.com/one'
const secondLink = 'https://example.com/two'

export const setup = async ({ Editor, SideBar, Terminal, Workspace }: TestContext): Promise<void> => {
  await Terminal.killAll()
  await Workspace.setFiles([])
  // a neutral prompt, so that the output is the same on every machine
  await Workspace.updateWorkspaceSettings({ 'terminal.integrated.env.linux': { PS1: '$ ' }, 'terminal.integrated.gpuAcceleration': 'off' })
  await Editor.closeAll()
  await SideBar.hide()
  await Terminal.show({
    waitForReady: true,
  })
  await Terminal.execute(`clear; echo ${firstLink}; echo; echo ${secondLink}`)
  await Terminal.shouldContainText(secondLink)
}

export const run = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.hoverSecondLinkWhileFirstHoverIsLocked({ firstLink, secondLink })
}

export const teardown = async ({ Terminal }: TestContext): Promise<void> => {
  await Terminal.killAll()
}
