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
  await ActivityBar.showSourceControl()
  // Never modify an enclosing repository, for example when the checkout is a linked worktree.
  await SourceControl.shouldHaveHistoryItem('initial commit', { timeout: 15_000 })
}

export const run = async ({ Git, SourceControl }: TestContext): Promise<void> => {
  await SourceControl.createBranch('feature')
  await Git.waitForRef('branch', 'feature', true)
  await SourceControl.checkoutBranch('main')
  await SourceControl.deleteBranch('feature')
  await Git.waitForRef('branch', 'feature', false)
}
