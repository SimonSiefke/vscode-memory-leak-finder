import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Explorer, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'first line\n',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await ActivityBar.showExplorer()
  await Editor.open('file.txt')
  // the view only has rows for groups when there is more than one group
  await Editor.splitRight()
  await Explorer.showView('Open Editors')
}

export const run = async ({ Explorer }: TestContext): Promise<void> => {
  await Explorer.hideView('Open Editors')
  await Explorer.showView('Open Editors')
}

export const teardown = async ({ Editor, Explorer }: TestContext): Promise<void> => {
  await Explorer.hideView('Open Editors')
  await Editor.closeAllEditorGroups()
}
