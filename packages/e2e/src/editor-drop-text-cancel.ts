import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.document-drop-slow.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Document Drop Slow',
    path: 'packages/e2e/fixtures/sample.document-drop-slow',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
  await Editor.open('file.txt')
  await Editor.setCursor(1, 1)
}

export const run = async ({ Editor, StatusBar }: TestContext): Promise<void> => {
  await Editor.dropText('dropped')
  await StatusBar.item(statusItem).shouldHaveText('loading', { timeout: 10_000 })
  // typing cancels the drop
  await Editor.type('a')
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
  await Editor.undo()
  await Editor.shouldHaveText('hello world')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
