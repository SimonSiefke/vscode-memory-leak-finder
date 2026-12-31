import type { TestContext } from '../types.ts'

export const skip = 1

let count = 0

export const setup = async ({ Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  count = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'other', name: 'other-file.txt' }])
  await Explorer.focus()
  await Explorer.shouldHaveItem('other-file.txt')
}

export const run = async ({ Explorer, Workspace }: TestContext): Promise<void> => {
  count++
  const folder = `folder-${count}`
  await Workspace.add({ content: 'text', name: `${folder}/sample.txt` })
  await Explorer.shouldHaveItem(folder)
  await Explorer.openFindWithMatchInFolder('sample', folder)
  await Explorer.closeFind()
  await Workspace.remove(folder)
}
