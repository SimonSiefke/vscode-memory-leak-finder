import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 40

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles(
    Array.from({ length: fileCount }, (_, i) => ({
      content: '<div><p>abc</p></div>\n',
      name: `file-${i}.txt`,
    })),
  )
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  // a new file each time: the parsed content is stored by file name
  await Editor.open(`file-${index++}.txt`)
  await Editor.setCursor(1, 10)
  await QuickPick.executeCommand('Emmet: Balance (outward)')
  await Editor.shouldHaveCursorPosition('Ln 1, Col 12 (3 selected)')
  await Editor.closeAll()
}
