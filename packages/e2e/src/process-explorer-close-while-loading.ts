import type { TestContext } from '../types.ts'

export const skip = 1

const statusBarItemId = 'memory-leak-fixtures.process-explorer-close-while-loading.processExplorerFixture'

let closed = 0

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  closed = 0
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'a', name: 'a.txt' }])
  await Extensions.addIfMissing({
    expectedName: 'Process Explorer Close While Loading',
    path: 'packages/e2e/fixtures/sample.process-explorer-close-while-loading',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('a.txt')
  await StatusBar.item(statusBarItemId).shouldHaveText('Process Explorer closed: 0', { timeout: 60_000 })
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Process Explorer Fixture: Open And Close')
  closed++
  await StatusBar.item(statusBarItemId).shouldHaveText(`Process Explorer closed: ${closed}`, { timeout: 20_000 })
  await Editor.shouldHaveActiveTab('a.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
