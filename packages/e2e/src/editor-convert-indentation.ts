import type { TestContext } from '../types.ts'

export const skip = 1

const content = 'function add() {\n  if (true) {\n    return 1\n  }\n}\n'

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content,
      name: 'file.ts',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.ts')
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Convert Indentation to Tabs')
  await StatusBar.item('status.editor.indentation').shouldHaveText('Tab Size: 2')
  await QuickPick.executeCommand('Convert Indentation to Spaces')
  await StatusBar.item('status.editor.indentation').shouldHaveText('Spaces: 2')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
