import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'needle in a haystack\n',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.showPicker('Search: Quick Search', 'Enter a term to search for across your files.')
  await QuickPick.type('needle')
  await QuickPick.shouldHaveItem('needle in a haystack')
  await QuickPick.hide()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
