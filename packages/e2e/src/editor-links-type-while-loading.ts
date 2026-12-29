import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.document-links-slow.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Document Links Slow',
    path: 'packages/e2e/fixtures/sample.document-links-slow',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
  await Editor.open('file.txt')
  await StatusBar.item(statusItem).shouldHaveText('loading 1', { timeout: 10_000 })
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 20_000 })
  await Editor.setCursor(1, 1)
}

export const run = async ({ Editor, StatusBar }: TestContext): Promise<void> => {
  await Editor.type('a')
  await StatusBar.item(statusItem).shouldHaveText('loading 1', { timeout: 10_000 })
  // the links are requested again while the previous request is still running
  await Editor.deleteCharactersLeft({ count: 1 })
  await StatusBar.item(statusItem).shouldHaveText('loading 2', { timeout: 10_000 })
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 20_000 })
  await Editor.shouldHaveText('hello world')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  // the file has unsaved changes after typing
  await Editor.save()
  await Editor.closeAll()
}
