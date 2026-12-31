import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Tree View Recreate',
    path: 'packages/e2e/fixtures/sample.tree-view-recreate',
  })
  await QuickPick.waitForCommand('View: Show Tree View Recreate', 60_000)
  await QuickPick.executeCommand('View: Show Tree View Recreate')
  await SideBar.shouldHaveTreeItem('Item 0')
}

export const run = async ({ QuickPick, SideBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Tree View Recreate: Toggle Second View')
  await SideBar.shouldHaveView('Second View', true)
  await QuickPick.executeCommand('Tree View Recreate: Toggle Second View')
  await SideBar.shouldHaveView('Second View', false)
}
