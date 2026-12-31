import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Extensions, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'View Container Toggle',
    path: 'packages/e2e/fixtures/sample.view-container-toggle',
  })
  await QuickPick.waitForCommand('View Container Toggle: Toggle', 60_000)
  await ActivityBar.shouldHaveItem('Toggled Container', false)
}

export const run = async ({ ActivityBar, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('View Container Toggle: Toggle')
  await ActivityBar.shouldHaveItem('Toggled Container', true)
  await QuickPick.executeCommand('View Container Toggle: Toggle')
  await ActivityBar.shouldHaveItem('Toggled Container', false)
}
