import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.references-slow-document.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'References Slow Document',
    path: 'packages/e2e/fixtures/sample.references-slow-document',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
  await Editor.open('file.txt')
  await Editor.setCursor(1, 3)
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Peek References')
  await StatusBar.item(statusItem).shouldHaveText('loading')
  // close the widget before the referenced file is loaded
  await Editor.closePeekDefinition()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
