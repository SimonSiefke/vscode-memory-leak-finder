import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await QuickPick.waitForCommand('Git: Clone', 60_000)
}

export const run = async ({ QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Git: Clone', { stayVisible: true })
  await QuickPick.shouldHaveItem(' Clone from GitHub')
  await QuickPick.hide()
}
