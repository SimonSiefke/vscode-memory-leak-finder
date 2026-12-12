import type { TestContext } from '../types.js'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Panel, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hide()
  // @ts-ignore
  await ActivityBar.resetViewLocations()
  await Panel.show()
}

export const run = async ({ ActivityBar, Output, Panel }: TestContext): Promise<void> => {
  // ensure output view is visible in panel
  await Panel.show()
  // @ts-ignore
  await Output.show()
  // @ts-ignore
  await Output.moveOutputToSidebar()
  // Move it back so that the next iteration starts from the panel again.
  // @ts-ignore
  await ActivityBar.resetViewLocations()
}
