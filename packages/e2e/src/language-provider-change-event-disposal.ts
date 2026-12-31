import type { TestContext } from '../types.ts'

export const skip = 1

const stateItem = 'memory-leak-fixtures.language-provider-change-event-disposal.state'

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([{ content: 'first line\n  second line\n  third line\n', name: 'file.txt' }])
  await Extensions.addIfMissing({
    expectedName: 'Language Provider Change Event Disposal',
    path: 'packages/e2e/fixtures/sample.language-provider-change-event-disposal',
  })
  await StatusBar.item(stateItem).shouldHaveText('features off', { timeout: 60_000 })
  await SideBar.hide()
  await Editor.closeAll()
  await Editor.open('file.txt')
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Sample Language: Enable Features')
  await StatusBar.item(stateItem).shouldHaveText('features on', { timeout: 30_000 })
  await Editor.shouldHaveCodeLens({ timeout: 30_000 })
  await QuickPick.executeCommand('Sample Language: Disable Features')
  await StatusBar.item(stateItem).shouldHaveText('features off', { timeout: 30_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
