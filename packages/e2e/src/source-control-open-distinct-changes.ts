import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 25

let index = 0

const getName = (i: number): string => `file-${String(i).padStart(2, '0')}.txt`

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Editor.closeAll()
  await Workspace.setFiles(Array.from({ length: fileCount }, (_, i) => ({ content: `before${i}\n`, name: getName(i) })))
  await Git.init()
  await Git.add()
  await Git.commit('first commit')
  for (let i = 0; i < fileCount; i++) {
    await Workspace.add({ content: `after${i}\n`, name: getName(i) })
  }
  await ActivityBar.showSourceControl()
  await SourceControl.shouldHaveUnstagedFile(getName(0))
}

export const run = async ({ DiffEditor, Editor, SourceControl }: TestContext): Promise<void> => {
  // another file each time, so that everything that is kept for a file is visible
  const i = index++
  await SourceControl.openChange(getName(i))
  await DiffEditor.expectModified(`after${i}`)
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
