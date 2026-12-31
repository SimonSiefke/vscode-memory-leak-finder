import type { TestContext } from '../types.ts'

export const skip = 1

const commands = [
  'Preferences: Open Settings (UI)',
  'Preferences: Open Keyboard Shortcuts',
  'Developer: Show Running Extensions',
  'Preferences: Open Profiles (UI)',
  'Help: Welcome',
  'Search Editor: New Search Editor',
]

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: JSON.stringify({ 'workbench.editor.useModal': 'off' }), name: '.vscode/settings.json' },
    { content: 'b', name: 'b.txt' },
  ])
  await SideBar.hide()
  await Editor.open('b.txt')
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('View: Split Editor Right')
  for (const command of commands) {
    await QuickPick.executeCommand(command)
  }
  // closes the group too, so that its editor panes are disposed
  await QuickPick.executeCommand('View: Close All Editors in Group')
  await Editor.shouldHaveActiveTab('b.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
