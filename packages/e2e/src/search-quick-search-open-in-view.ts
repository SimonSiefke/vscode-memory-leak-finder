import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'first sample\n', name: 'file.txt' }])
  await ActivityBar.showSearch()
}

export const run = async ({ Search }: TestContext): Promise<void> => {
  await Search.openQuickSearchInSearchView({ query: 'sample', results: ['file.txt1', 'first sample'] })
}
