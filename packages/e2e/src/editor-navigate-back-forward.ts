import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'a',
      name: 'a.txt',
    },
    {
      content: 'b',
      name: 'b.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('a.txt')
  await Editor.open('b.txt')
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Go Back')
  await Editor.shouldHaveActiveTab('a.txt')
  await QuickPick.executeCommand('Go Forward')
  await Editor.shouldHaveActiveTab('b.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
