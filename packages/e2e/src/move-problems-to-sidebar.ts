import type { TestContext } from '../types.js'

export const skip = 1

export const setup = async ({ ActivityBar, Editor, Panel, SideBar }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SideBar.hide()
  // @ts-ignore
  await ActivityBar.resetViewLocations()
  await Panel.show()
}

export const run = async ({ ActivityBar, Panel, Problems }: TestContext): Promise<void> => {
  // ensure problems view is visible in panel
  await Panel.show()
  // @ts-ignore
  await Problems.show()
  // @ts-ignore
  await Problems.moveProblemsToSidebar()
  // Move it back so that the next iteration starts from the panel again.
  // @ts-ignore
  await ActivityBar.resetViewLocations()
  await Panel.hide()
}
