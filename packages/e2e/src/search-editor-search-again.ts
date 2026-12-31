import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Search, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'sample text',
      name: 'search-result.txt',
    },
  ])
  await Editor.closeAll()
  await ActivityBar.showSearch()
  await Search.type('sample')
  await Search.toHaveResults(['search-result.txt1', 'sample text'])
  await Search.openEditor()
}

export const run = async ({ QuickPick, Search, Workspace }: TestContext): Promise<void> => {
  for (const text of ['sample other', 'sample text']) {
    await Workspace.writeFile('search-result.txt', text)
    await QuickPick.executeCommand('Search Editor: Search Again')
    await Search.shouldHaveEditorLine(text)
  }
}
