import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Electron, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'sample text', name: 'file.txt' }])
  await Editor.closeAll()
  await SideBar.hide()
  // opens the profiles editor in a tab, so that it can be closed
  await Workspace.updateWorkspaceSettings({ 'workbench.editor.useModal': 'off' })
  // gives the window the keyboard focus
  await Editor.open('file.txt')
  await Editor.closeAll()
  await Electron.mockDialog({
    response: 1,
  })
  await QuickPick.waitForCommand('Profiles: New Profile...')
}

export const run = async ({ Editor, Profile }: TestContext): Promise<void> => {
  await Profile.create({
    name: 'test',
    removeOthers: true,
  })
  await Profile.removeAndWait({
    name: 'test',
  })
  await Editor.closeAll()
}
