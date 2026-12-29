import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: '', name: 'notebook.vmlf-run-cell' }])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Notebook Run Cell',
    path: 'packages/e2e/fixtures/sample.notebook-run-cell-and-close',
  })
  // no anonymous token from GitHub
  await Workspace.updateWorkspaceSettings({ 'chat.allowAnonymousAccess': false })
  // VS Code disables the Copilot extension in a new profile. It works without an account here.
  await QuickPick.executeCommand('Extensions: Enable All Extensions')
  await Extensions.show()
  await Extensions.search('@builtin GitHub Copilot')
  await Extensions.first.shouldBe('GitHub Copilot')
  for (let attempt = 1; ; attempt++) {
    try {
      await Extensions.first.shouldHaveActivationTime()
      break
    } catch (error) {
      // The first activation of the extension can take longer than the check waits.
      if (attempt === 5) {
        throw error
      }
    }
  }
  await SideBar.hide()
  await Notification.closeAll({ force: true })
}

export const run = async ({ Editor, Notebook, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Notebook Run Cell: Open And Run')
  await Notebook.shouldHaveCellExecutionState({ index: 0, state: 'success' })
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
