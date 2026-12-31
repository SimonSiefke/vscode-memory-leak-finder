import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await QuickPick.waitForCommand('Debug: Select Debug Session', 60_000)
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Debug: Select Debug Session', { stayVisible: true })
  await QuickPick.shouldHaveItem(' Start a New Debug Session')
  await QuickPick.hide()
}
