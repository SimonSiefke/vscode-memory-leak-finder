import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.semantic-tokens-multiple-providers.semantic-tokens'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    { content: 'hello world', name: 'file.txt' },
    { content: JSON.stringify({ 'editor.semanticHighlighting.enabled': true }, null, 2) + '\n', name: '.vscode/settings.json' },
  ])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Semantic Tokens Multiple Providers',
    path: 'packages/e2e/fixtures/sample.semantic-tokens-multiple-providers',
  })
  await SideBar.hide()
  await StatusBar.item(statusItem).shouldHaveText('0 token results', { timeout: 60_000 })
}

export const run = async ({ Editor, StatusBar }: TestContext): Promise<void> => {
  // both providers return tokens, but only one result is used
  await Editor.open('file.txt')
  await StatusBar.item(statusItem).shouldHaveText('2 token results', { timeout: 10_000 })
  await Editor.closeAll()
  await StatusBar.item(statusItem).shouldHaveText('0 token results', { timeout: 10_000 })
}
