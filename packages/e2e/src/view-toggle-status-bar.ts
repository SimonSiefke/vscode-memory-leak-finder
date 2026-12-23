import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}

export const run = async ({ View }: TestContext): Promise<void> => {
  await View.setStatusBarVisible(false)
  await View.setStatusBarVisible(true)
}
