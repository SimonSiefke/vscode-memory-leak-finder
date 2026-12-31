import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles([])
  await Editor.closeAll()
  await Explorer.focus()
}

export const run = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  // a new file each time, so that everything that is kept for a deleted file is visible
  const name = `file-${index++}.txt`
  await Workspace.add({ content: `content of ${name}`, name })
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem(name)
  await Explorer.openItem(name)
  await Editor.shouldHaveText(`content of ${name}`, name)
  await Explorer.focus()
  await Explorer.selectItem(name)
  await Explorer.delete(name)
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
