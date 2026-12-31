import type { TestContext } from '../types.ts'

export const skip = 1

let index = 0

export const setup = async ({ ActivityBar, Editor, Git, SourceControl, Workspace }: TestContext): Promise<void> => {
  index = 0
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
  // a new name each time, so that everything that is kept for a name is visible
  const name = `feature-${10 + index++}`
  await SourceControl.createBranch(name)
  await Git.waitForRef('branch', name, true)
  await SourceControl.checkoutBranch('main')
  await SourceControl.deleteBranch(name)
  await Git.waitForRef('branch', name, false)
}
