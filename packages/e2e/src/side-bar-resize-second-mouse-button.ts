import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ ActivityBar, Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await ActivityBar.showExplorer()
}

export const run = async ({ SideBar }: TestContext): Promise<void> => {
  await SideBar.resizeWithSecondMouseButton()
}
