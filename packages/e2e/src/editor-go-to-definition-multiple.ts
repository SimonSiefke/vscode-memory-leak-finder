import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Extensions, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    { content: 'define alpha\n\ndefine alpha\n', name: 'definitions.txt' },
    { content: JSON.stringify({ 'editor.gotoLocation.multipleDefinitions': 'goto' }, null, 2) + '\n', name: '.vscode/settings.json' },
  ])
  await Editor.closeAll()
  await Editor.goToFile({
    column: 9,
    file: 'definitions.txt',
    line: 3,
  })
  await Extensions.add({
    expectedName: 'Multiple Definitions',
    path: 'packages/e2e/fixtures/sample.multiple-definitions',
  })
  await QuickPick.waitForCommand('Go to Definition', 60_000)
}

export const run = async ({ Editor, StatusBar }: TestContext): Promise<void> => {
  const selection = StatusBar.item('status.editor.selection')
  await Editor.goToDefinition()
  await selection.shouldHaveText('Ln 1, Col 8')
  await Editor.goToNextSymbolFromResult()
  await selection.shouldHaveText('Ln 3, Col 8')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
