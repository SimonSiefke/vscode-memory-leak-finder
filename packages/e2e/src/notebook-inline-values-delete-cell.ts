import type { TestContext } from '../types.ts'

export const skip = 1

let runCount = 0

export const setup = async ({ Editor, Extensions, Notebook, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  runCount = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-inline-values' }])
  await Extensions.addIfMissing({
    expectedName: 'Notebook Inline Values',
    path: 'packages/e2e/fixtures/sample.notebook-inline-values',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Notification.closeAll({ force: true })
  await QuickPick.executeCommand('Notebook Inline Values: Open Notebook')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Inline Values: Add Cell')
  runCount++
  await Notebook.shouldHaveCellText({ index: 1, text: `cell value ${runCount}` })
}

export const run = async ({ Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Inline Values: Delete Cell')
  await Notebook.shouldHaveCellCount(1)
  await QuickPick.executeCommand('Notebook Inline Values: Add Cell')
  runCount++
  await Notebook.shouldHaveCellText({ index: 1, text: `cell value ${runCount}` })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
