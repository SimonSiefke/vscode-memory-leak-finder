import type { TestContext } from '../types.ts'

export const skip = 1

const callTool = async ({ Notification, QuickPick }: Pick<TestContext, 'Notification' | 'QuickPick'>): Promise<void> => {
  await QuickPick.executeCommand('Mcp Tool Sample: Call Tool')
  await Notification.shouldHaveItem('Tool result: Hello world')
  await Notification.closeAll({ force: true })
}

export const setup = async ({ Editor, Extensions, Notification, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Extensions.add({
    expectedName: 'Mcp Tool Sample',
    path: 'packages/e2e/fixtures/sample.mcp-tool',
  })
  await QuickPick.waitForCommand('Mcp Tool Sample: Call Tool', 60_000)
  // the first call also starts the server
  await callTool({ Notification, QuickPick })
}

export const run = async ({ Notification, QuickPick }: TestContext): Promise<void> => {
  await callTool({ Notification, QuickPick })
}
