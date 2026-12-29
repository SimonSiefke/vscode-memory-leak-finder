import type { TestContext } from '../types.ts'

export const skip = 1

const statusItem = 'memory-leak-fixtures.test-followup-slow.state'

export const setup = async ({ Editor, Extensions, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([{ content: 'expect(1).toBe(2)\n', name: 'peek.txt' }])
  await Editor.closeAll()
  await Editor.goToFile({
    column: 1,
    file: 'peek.txt',
    line: 1,
  })
  await Extensions.addIfMissing({
    expectedName: 'Test Followup Slow',
    path: 'packages/e2e/fixtures/sample.test-followup-slow',
  })
  await QuickPick.waitForCommand('Test Followup Slow: Run Failing Test', 60_000)
  await QuickPick.executeCommand('Test Followup Slow: Run Failing Test')
  // this command is available once there are test results
  await QuickPick.waitForCommand('Test: Peek Output', 60_000)
}

export const run = async ({ StatusBar, Testing }: TestContext): Promise<void> => {
  await Testing.peekOutput()
  await StatusBar.item(statusItem).shouldHaveText('loading', { timeout: 10_000 })
  // close the peek view before the follow-up actions are available
  await Testing.closePeek()
  await StatusBar.item(statusItem).shouldHaveText('idle', { timeout: 10_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
