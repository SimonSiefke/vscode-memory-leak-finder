import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'other', name: 'other-file.txt' }])
  await Explorer.focus()
  await Explorer.shouldHaveItem('other-file.txt')
}

export const run = async ({ Explorer, Workspace }: TestContext): Promise<void> => {
  // a new folder each time, so that everything that is kept for a folder is visible
  const folder = `folder-${index++}`
  await Workspace.add({ content: 'text', name: `${folder}/first.txt` })
  await Workspace.add({ content: 'text', name: `${folder}/second.txt` })
  await Explorer.refresh()
  await Explorer.shouldHaveItem(folder)
  await Explorer.expand(folder)
  await Explorer.shouldHaveItem('first.txt')
  await Workspace.remove(folder)
  await Explorer.refresh()
  await Explorer.not.toHaveItem(folder)
}
