import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: '{\n  "name": "sample"\n}\n',
      name: 'package.json',
    },
  ])
  await Editor.open('package.json')
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  await StatusBar.clickLanguageStatusLink('Show Schemas')
  await QuickPick.shouldHaveItem('Learn more about JSON schema configuration...')
  await QuickPick.hide()
}
