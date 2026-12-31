import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ DiffEditor, Editor, ExtensionDetailView, Extensions, SideBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: JSON.stringify({ 'workbench.editor.useModal': 'off' }), name: '.vscode/settings.json' },
    { content: 'a', name: 'a.txt' },
    { content: 'b', name: 'b.txt' },
    { content: 'c', name: 'c.txt' },
  ])
  await Editor.open('c.txt')
  await DiffEditor.open({ file1: 'a.txt', file1Content: 'a', file2: 'b.txt', file2Content: 'b' })
  await Extensions.show()
  await Extensions.search('@builtin html')
  await Extensions.first.shouldBe('HTML Language Basics')
  await Extensions.first.click()
  await ExtensionDetailView.shouldHaveHeading('HTML Language Basics')
  await SideBar.hide()
  await Editor.switchToTab('c.txt')
  await Editor.shouldHaveText('c')
}

export const run = async ({ Editor, ExtensionDetailView }: TestContext): Promise<void> => {
  // the tabs are clicked, because the webview with the readme can take the keyboard focus
  await Editor.switchToTab('b.txt')
  await Editor.shouldHaveActiveTab('b.txt')
  await Editor.switchToTab('extension')
  await ExtensionDetailView.shouldHaveHeading('HTML Language Basics')
  await Editor.switchToTab('c.txt')
  await Editor.shouldHaveText('c')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
