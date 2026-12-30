import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor, References, SideBar }: TestContext): Promise<void> => {
  await Editor.open('models.rs')
  try {
    await Editor.setCursor(42, 12)
    await Editor.findAllReferences()
    await References.shouldBeVisible()
    await References.shouldHaveMessage('4 results in 3 files')
    await References.clear()
  } finally {
    await SideBar.hide()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
