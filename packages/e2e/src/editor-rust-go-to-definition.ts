import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor } = context
  await Editor.open('main.rs')
  try {
    await Editor.setCursor(5, 28)
    await Editor.goToDefinition()
    await RustDevelopment.waitForActiveTab(context, 'models.rs')
    await Editor.shouldHaveActiveLineNumber(42)
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
