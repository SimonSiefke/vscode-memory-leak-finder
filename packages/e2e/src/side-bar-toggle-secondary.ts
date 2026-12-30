import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hideSecondary()
}

export const run = async ({ SideBar }: TestContext): Promise<void> => {
  await SideBar.showSecondary()
  await SideBar.hideSecondary()
}
