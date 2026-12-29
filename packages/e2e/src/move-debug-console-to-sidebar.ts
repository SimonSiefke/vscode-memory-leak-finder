import type { TestContext } from '../types.js'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Panel, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hide()
  await ActivityBar.resetViewLocations()
  await Panel.hide()
}

export const run = async ({ ActivityBar, DebugConsole, Panel }: TestContext): Promise<void> => {
  await DebugConsole.show()
  await DebugConsole.moveToSideBar()
  // Move it back so that the next iteration starts from the panel again.
  await ActivityBar.resetViewLocations()
  await Panel.hide()
}
