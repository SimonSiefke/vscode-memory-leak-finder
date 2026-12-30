import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 60

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles(
    Array.from({ length: fileCount }, (_, i) => ({
      content: `{ "value": ${i} \n`,
      name: `data-${i}.json`,
    })),
  )
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  // a new file each time: the number of problems is stored by file
  await Editor.open(`data-${index++}.json`)
  await Editor.shouldHaveSquigglyError()
  await Editor.closeAll()
  // the json extension removes the problems after the file is closed
  await new Promise((resolve) => setTimeout(resolve, 500))
}
