import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor, Problems }: TestContext): Promise<void> => {
  await Editor.open('pricing.rs')
  try {
    await Editor.setCursor(2, 5)
    await Editor.type('let _oops: u32 = "oops"; ')
    await Editor.save({ viaKeyBoard: true })
    await Editor.shouldHaveSquigglyError()
    await Problems.show()
    // rust-analyzer's native diagnostic plus the cargo check (check on save) diagnostic.
    await Problems.shouldHaveCount(2)
    await Problems.hide()
    await Editor.undo()
    await Editor.save({ viaKeyBoard: true })
    await Editor.shouldNotHaveSquigglyError()
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
