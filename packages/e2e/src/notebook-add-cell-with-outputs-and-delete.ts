import type { TestContext } from '../types.ts'

export const skip = 1

let runCount = 0

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  runCount = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-rich-outputs' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Rich Outputs',
    path: 'packages/e2e/fixtures/sample.notebook-rich-outputs',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Rich Outputs: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Rich Outputs: Add Cell')
  runCount++
  await Notebook.shouldHaveOutput(`output ${runCount}`)
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Rich Outputs: Delete Cell')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Rich Outputs: Add Cell')
  runCount++
  await Notebook.shouldHaveOutput(`output ${runCount}`)
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
