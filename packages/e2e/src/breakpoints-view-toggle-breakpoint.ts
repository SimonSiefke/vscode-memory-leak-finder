import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Extensions.add({
    expectedName: 'Breakpoints',
    path: 'packages/e2e/fixtures/sample.breakpoints',
  })
  await Workspace.setFiles([
    {
      content: 'const a = 1\n',
      name: 'file.js',
    },
  ])
  await Editor.closeAll()
  await Editor.goToFile({
    column: 1,
    file: 'file.js',
    line: 1,
  })
  await Editor.removeAllBreakpoints()
  // the breakpoints view is only shown while there is a breakpoint
  await QuickPick.executeCommand('View: Show Run and Debug')
  await Editor.goToFile({
    column: 1,
    file: 'file.js',
    line: 1,
  })
}

export const run = async ({ Editor, SideBar }: TestContext): Promise<void> => {
  await Editor.toggleBreakpoint({ viaKeyBoard: true })
  await SideBar.shouldHaveTreeItem('file.js')
  await Editor.toggleBreakpoint({ viaKeyBoard: true })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
