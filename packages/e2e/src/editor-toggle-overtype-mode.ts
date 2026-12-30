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
  await QuickPick.executeCommand('View: Toggle Overtype/Insert Mode')
  await StatusBar.shouldHaveItem('status.editor.inputMode', true)
  await QuickPick.executeCommand('View: Toggle Overtype/Insert Mode')
  await StatusBar.shouldHaveItem('status.editor.inputMode', false)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
