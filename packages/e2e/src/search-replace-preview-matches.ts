import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Search, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: `first sample${'\n'.repeat(200)}second sample`, name: 'file.txt' }])
  await ActivityBar.showSearch()
  await Search.type('sample')
  await Search.toHaveResults(['file.txt2', 'first sample', 'second sample'])
  await Search.typeReplace('other')
}

export const run = async ({ Search }: TestContext): Promise<void> => {
  // Each click shows the replace preview of the same file and scrolls to the clicked match.
  await Search.openReplacePreview({ index: 1, modified: 'first other' })
  await Search.openReplacePreview({ index: 2, modified: 'second other' })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
