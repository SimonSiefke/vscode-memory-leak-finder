import type { TestContext } from '../types.js'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Panel, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'sample text',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await SideBar.hide()
  await Panel.hide()
  await ActivityBar.resetViewLocations()
}

export const run = async ({ ActivityBar, Search }: TestContext): Promise<void> => {
  await ActivityBar.showSearch()
  // the message above the results contains links
  await Search.type('sample')
  await Search.toHaveResults(['file.txt1', 'sample text'])
  await ActivityBar.moveSearchToPanel()
  await ActivityBar.resetViewLocations()
}
