import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, QuickPick } = context
  await Editor.open('main.rs')
  try {
    await Editor.setCursor(5, 28)
    await QuickPick.executeCommand('Peek Definition')
    await RustDevelopment.waitFor(
      context,
      `[...document.querySelectorAll('.peekview-widget .peekview-title')].some((title) => title.textContent.includes('models.rs'))`,
      'peek definition widget for models.rs',
    )
    await Editor.closePeekDefinition()
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
