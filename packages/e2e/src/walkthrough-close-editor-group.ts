import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: 'sample text',
      name: 'file.txt',
    },
  ])
  await Editor.open('file.txt')
  await SideBar.hide()
}

export const run = async ({ Editor, QuickPick, WelcomePage }: TestContext): Promise<void> => {
  await Editor.newEditorGroupRight()
  await QuickPick.executeCommand('Help: Get Started with Accessibility Features')
  // the steps of this walkthrough show their media in a webview
  await WelcomePage.expandStepByIndex(0)
  await Editor.closeActiveEditorGroup()
  await Editor.shouldHaveEditorGroupCount(1)
}
