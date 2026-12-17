import type { TestContext } from '../types.js'

export const skip = 1

export const requiresNetwork = 1

export const setup = async ({ Editor, Extensions, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: 'a',
      name: 'test.txt',
    },
  ])
  await Extensions.add({
    expectedName: 'inline-completion-provider',
    path: '.vscode-extensions-source/inline-completion-provider',
  })
  await Editor.open('test.txt')
  await Editor.shouldHaveBreadCrumb('test.txt')
  await Extensions.show()
  await Extensions.search(`@id:e2e-tests.inline-completion-provider`)
  await Extensions.first.shouldHaveActivationTime()
  await SideBar.hide()
  await Editor.waitforTextFileReady('test.txt')
  await Editor.shouldHaveText('a')
  await Editor.deleteAll()
  await Editor.save({ viaKeyBoard: true })
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.shouldHaveText('')
  await Editor.type('a')
  await Editor.shouldHaveInlineCompletion('bcdef')
  await Editor.acceptInlineCompletion()
  await Editor.shouldHaveText('abcdef')
  await Editor.deleteAll()
  await Editor.save({ viaKeyBoard: true })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
