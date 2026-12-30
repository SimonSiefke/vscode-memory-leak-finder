import type { TestContext } from '../types.ts'

export const skip = 1

let runCount = 0

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  runCount = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-cell-outputs' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Cell Outputs',
    path: 'packages/e2e/fixtures/sample.notebook-run-cell-outputs',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Cell Outputs: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Cell Outputs: Run Cell')
  runCount++
  await Notebook.shouldHaveOutput(`output ${runCount}`)
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  // an output that is hidden when it is cleared, then a new one that is visible at the end of the run
  await QuickPick.executeCommand('Notebook: Collapse All Cell Outputs')
  await Notebook.clearAllOutputs()
  await QuickPick.executeCommand('Notebook: Expand All Cell Outputs')
  await QuickPick.executeCommand('Notebook Cell Outputs: Run Cell')
  runCount++
  await Notebook.shouldHaveOutput(`output ${runCount}`)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
