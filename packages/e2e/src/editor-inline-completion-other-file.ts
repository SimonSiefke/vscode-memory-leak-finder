import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.inline-completion-other-file.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'foo', name: 'file.txt' }])
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Inline Completion Other File',
    path: 'packages/e2e/fixtures/sample.inline-completion-other-file',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 60_000 })
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await Editor.open('file.txt')
  await QuickPick.executeCommand('Trigger Inline Suggestion')
  await StatusBar.item(statusItem).shouldHaveText('provided', { timeout: 10_000 })
  await new Promise((resolve) => setTimeout(resolve, 1000))
  await Editor.closeAll()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
