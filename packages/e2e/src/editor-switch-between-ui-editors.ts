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

export const setup = async ({ Editor, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: JSON.stringify({ 'workbench.editor.useModal': 'off' }), name: '.vscode/settings.json' },
    { content: 'b', name: 'b.txt' },
  ])
  await SideBar.hide()
  await Editor.open('b.txt')
  for (const command of commands) {
    await QuickPick.executeCommand(command)
  }
  await QuickPick.executeCommand('View: Open Next Editor')
  await Editor.shouldHaveActiveTab('b.txt')
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  // once around through all tabs
  for (let i = 0; i <= commands.length; i++) {
    await QuickPick.executeCommand('View: Open Next Editor')
  }
  await Editor.shouldHaveActiveTab('b.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
