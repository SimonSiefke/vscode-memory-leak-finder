import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'initial\n',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Git.init()
  await Git.add()
  await Git.commit('initial commit')
  await Workspace.writeFile('file.txt', 'changed\n')
  await ActivityBar.showSourceControl()
  // Never modify an enclosing repository, for example when the checkout is a linked worktree.
  await SourceControl.shouldHaveHistoryItem('initial commit', { timeout: 15_000 })
}

export const run = async ({ SourceControl }: TestContext): Promise<void> => {
  await SourceControl.shouldHaveUnstagedFile('file.txt')
  await SourceControl.stash('work in progress')
  await SourceControl.shouldNotHaveUnstagedFile('file.txt')
  await SourceControl.popLatestStash()
  await SourceControl.shouldHaveUnstagedFile('file.txt')
}
