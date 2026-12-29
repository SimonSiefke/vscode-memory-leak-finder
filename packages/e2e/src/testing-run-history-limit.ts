import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'vscode-memory-leak-finder.sample-test-runs.test-runs'
// only the results of the last 128 test runs are kept
let count = 128

export const setup = async ({ Editor, Extensions, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Test Runs',
    path: 'packages/e2e/fixtures/sample.test-runs',
  })
  await QuickPick.waitForCommand('Test Runs: Fill History', 60_000)
  await QuickPick.executeCommand('Test Runs: Fill History')
  await StatusBar.item(statusItem).shouldHaveText(`Test runs: ${count}`, { timeout: 60_000 })
}

export const run = async ({ QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Test Runs: Run')
  count++
  await StatusBar.item(statusItem).shouldHaveText(`Test runs: ${count}`, { timeout: 10_000 })
}
