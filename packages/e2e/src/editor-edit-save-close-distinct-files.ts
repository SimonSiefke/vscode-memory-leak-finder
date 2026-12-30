import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 40

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles(Array.from({ length: fileCount }, (_, i) => ({ content: `file ${i}\n`, name: `file-${i}.txt` })))
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  // a new file each time, so that everything that is kept for a file is visible
  await Editor.open(`file-${index++}.txt`)
  await Editor.focus()
  await Editor.type('edited ')
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
