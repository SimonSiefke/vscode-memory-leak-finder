import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.hover-verbosity-slow.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'hello world', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Hover Verbosity Slow',
    path: 'packages/e2e/fixtures/sample.hover-verbosity-slow',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
  await Editor.open('file.txt')
  await Editor.setCursor(1, 3)
}

export const run = async ({ Editor, Hover, StatusBar }: TestContext): Promise<void> => {
  await Editor.hover(/short description/)
  await Hover.increaseVerbosity()
  await StatusBar.item(statusItem).shouldHaveText('loading')
  // hide the hover before the longer description is available
  await Hover.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
