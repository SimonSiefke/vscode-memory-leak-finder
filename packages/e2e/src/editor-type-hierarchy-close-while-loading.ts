import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.type-hierarchy-slow-document.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Type Hierarchy Slow Document',
    path: 'packages/e2e/fixtures/sample.type-hierarchy-slow-document',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
  await Editor.open('file.txt')
  await Editor.setCursor(1, 3)
}

export const run = async ({ TypeHierarchy, StatusBar }: TestContext): Promise<void> => {
  await TypeHierarchy.open()
  await StatusBar.item(statusItem).shouldHaveText('loading')
  // close the widget before the preview file is loaded
  await TypeHierarchy.close()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
