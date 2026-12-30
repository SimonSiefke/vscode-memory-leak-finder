import type { TestContext } from '../types.ts'

export const skip = 1

const trustEditorTab = 'workspaceTrustEditor'

export const setup = async ({ Editor, Extensions, Notification, QuickPick, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'b', name: 'b.txt' }])
  await Extensions.addIfMissing({
    expectedName: 'Workspace Trust Editor',
    path: 'packages/e2e/fixtures/sample.workspace-trust-editor',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('b.txt')
  await QuickPick.executeCommand('Workspace Trust Fixture: Open Editor')
  // the first command of an extension can take long, because the extension host is still starting
  await Notification.waitForItem('Opened workspace trust editor')
  await Editor.shouldHaveActiveTab(trustEditorTab)
  await Editor.switchToTab('b.txt')
  await Editor.shouldHaveText('b')
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.switchToTab(trustEditorTab)
  await Editor.shouldHaveActiveTab(trustEditorTab)
  await Editor.switchToTab('b.txt')
  await Editor.shouldHaveText('b')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
