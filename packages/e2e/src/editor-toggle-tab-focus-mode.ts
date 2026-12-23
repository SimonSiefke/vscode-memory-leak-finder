import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'hello world',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.txt')
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Toggle Tab Key Moves Focus')
  await StatusBar.shouldHaveItem('status.editor.tabFocusMode', true)
  await QuickPick.executeCommand('Toggle Tab Key Moves Focus')
  await StatusBar.shouldHaveItem('status.editor.tabFocusMode', false)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
