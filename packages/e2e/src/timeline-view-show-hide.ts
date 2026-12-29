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
  await Explorer.showView('Timeline')
}

export const run = async ({ Explorer }: TestContext): Promise<void> => {
  await Explorer.hideView('Timeline')
  await Explorer.showView('Timeline')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
