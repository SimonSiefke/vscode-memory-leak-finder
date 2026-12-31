import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({
  ActivityBar,
  Editor,
  Extensions,
  Notebook,
  Notification,
  QuickPick,
  Search,
  SideBar,
  Workspace,
}: TestContext): Promise<void> => {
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
  await Notebook.shouldHaveOutput('output 1')
  await ActivityBar.showSearch()
  await Search.type('missing text')
  await Search.shouldHaveNoResults()
}

export const run = async ({ Search }: TestContext): Promise<void> => {
  // The open notebook is searched as well, including its outputs.
  await Search.type('cell')
  // two cells and the "Adjust cell output settings" message of two truncated outputs
  await Search.shouldHaveSummary(/^4 results in 1 file/)
  await Search.type('missing text')
  await Search.shouldHaveNoResults()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.saveAll()
  await Editor.closeAll()
}
