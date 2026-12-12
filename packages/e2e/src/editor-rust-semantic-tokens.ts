import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.open('models.rs')
  try {
    await Editor.setCursor(21, 12)
    await Editor.inspectTokens()
    await Editor.shouldHaveSemanticToken('struct')
    await Editor.closeInspectedTokens()
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
