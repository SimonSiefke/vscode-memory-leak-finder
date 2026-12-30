import type { TestContext } from '../types.js'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Panel, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hide()
  await ActivityBar.resetViewLocations()
  await Panel.show()
}

export const run = async ({ ActivityBar, Output, Panel }: TestContext): Promise<void> => {
  // ensure output view is visible in panel
  await Panel.show()
  await Output.show()
  await Output.moveOutputToSidebar()
  // Move it back so that the next iteration starts from the panel again.
  await ActivityBar.resetViewLocations()
}
