import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'first\nsecond\n',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.txt')
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  for (const sequence of ['CRLF', 'LF']) {
    await QuickPick.showPicker('Change End of Line Sequence', sequence)
    await QuickPick.select(sequence)
    await StatusBar.item('status.editor.eol').shouldHaveText(sequence)
  }
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
