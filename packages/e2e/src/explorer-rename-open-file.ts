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
  // a new file each time, so that everything that is kept for a renamed file is visible
  const i = index++
  const oldName = `before-${i}.txt`
  const newName = `after-${i}.txt`
  await Workspace.add({ content: `content ${i}`, name: oldName })
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem(oldName)
  await Explorer.openItem(oldName)
  await Editor.shouldHaveText(`content ${i}`, oldName)
  await Explorer.focus()
  await Explorer.selectItem(oldName)
  await Explorer.rename(oldName, newName)
  await Editor.shouldHaveText(`content ${i}`, newName)
  await Editor.closeAll()
  // the explorer must show the same number of rows after every run
  await Workspace.remove(newName)
  await Explorer.refresh()
  await Explorer.not.toHaveItem(newName)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
