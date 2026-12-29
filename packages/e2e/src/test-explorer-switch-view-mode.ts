import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, SideBar, Testing, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'expect(1).toBe(2)\n', name: 'peek.txt' }])
  await Editor.closeAll()
  await Editor.goToFile({
    column: 1,
    file: 'peek.txt',
    line: 1,
  })
  await Extensions.add({
    expectedName: 'Test Peek',
    path: 'packages/e2e/fixtures/sample.test-peek',
  })
  await QuickPick.waitForCommand('Test Peek: Run Failing Test', 60_000)
  await QuickPick.executeCommand('Test Peek: Run Failing Test')
  // this command is available once there are test results
  await QuickPick.waitForCommand('Test: Peek Output', 60_000)
  await Testing.focusOnTestExplorerView()
  await SideBar.shouldHaveTreeItem('Failing Test')
}

export const run = async ({ SideBar, Testing }: TestContext): Promise<void> => {
  await Testing.setViewMode('List')
  await SideBar.shouldHaveTreeItem('Failing Test')
  await Testing.setViewMode('Tree')
  await SideBar.shouldHaveTreeItem('Failing Test')
}
