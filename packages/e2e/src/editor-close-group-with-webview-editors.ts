import type { TestContext } from '../types.ts'

export const skip = 1

const statusBarItemId = 'memory-leak-fixtures.editor-group-with-webview-editors.groupFixture'

let closed = 0

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  closed = 0
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'a', name: 'a.txt' },
    {
      content: JSON.stringify(['text', 'readonly', 'customDiff', 'webview', 'extension', 'merge', 'interactive', 'terminal']),
      name: 'editors.json',
    },
    { content: 'a', name: 'a.fixture-text' },
    { content: 'b', name: 'b.fixture-text' },
    { content: 'a', name: 'a.fixture-readonly' },
    { content: 'a\nb\nc\n', name: 'base.txt' },
    { content: 'a\nb1\nc\n', name: 'input-1.txt' },
    // no open conflict, since the merge editor would ask before it closes
    { content: 'a\nb\nc\n', name: 'input-2.txt' },
    { content: 'a\nb1\nc\n', name: 'output.txt' },
  ])
  await Extensions.addIfMissing({
    expectedName: 'Editor Group With Webview Editors',
    path: 'packages/e2e/fixtures/sample.editor-group-with-webview-editors',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('a.txt')
  await StatusBar.item(statusBarItemId).shouldHaveText('Groups closed: 0', { timeout: 60_000 })
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Group Fixture: Open And Close')
  closed++
  await StatusBar.item(statusBarItemId).shouldHaveText(`Groups closed: ${closed}`, { timeout: 120_000 })
  await Editor.shouldHaveActiveTab('a.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
