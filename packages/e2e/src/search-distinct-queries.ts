import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 40

let index = 0

export const setup = async ({ ActivityBar, Editor, Workspace }: TestContext): Promise<void> => {
  index = 0
  // numbers with two digits, so that no query matches two files
  await Workspace.setFiles(Array.from({ length: fileCount }, (_, i) => ({ content: `word${i + 10} text`, name: `file-${i + 10}.txt` })))
  await Editor.closeAll()
  await ActivityBar.showSearch()
}

export const run = async ({ Search }: TestContext): Promise<void> => {
  // a new query each time, so that everything that is kept for a query is visible
  const id = 10 + index++
  await Search.type(`word${id}`)
  await Search.toHaveResults([`file-${id}.txt1`, `word${id} text`])
  await Search.deleteText()
}
