import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ CallHierarchy, Editor }: TestContext): Promise<void> => {
  await Editor.open('pricing.rs')
  try {
    await Editor.setCursor(5, 5)
    await CallHierarchy.open()
    await CallHierarchy.focusNext()
    await CallHierarchy.focusPrevious()
    await CallHierarchy.close()
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
