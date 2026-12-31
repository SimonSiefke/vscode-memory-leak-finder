import type { TestContext } from '../types.ts'

export const skip = 1

// only the results of the last 128 test runs are kept
let count = 128

export const setup = async ({ Editor, Extensions, QuickPick, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: 'line 1\nline 2\n',
      name: 'file.txt',
    },
  ])
  await Editor.closeAll()
  await Extensions.addIfMissing({
    expectedName: 'Test Inline Output',
    path: 'packages/e2e/fixtures/sample.test-inline-output',
  })
  await QuickPick.waitForCommand('Test Inline Output: Fill History', 60_000)
  // the output is only shown in editors that were open during the test run
  await Editor.open('file.txt')
  await QuickPick.executeCommand('Test Inline Output: Fill History')
  await Editor.shouldHaveInlineTestOutput(`output-${count}`, { timeout: 60_000 })
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Test Inline Output: Run')
  count++
  await Editor.shouldHaveInlineTestOutput(`output-${count}`, { timeout: 10_000 })
}
