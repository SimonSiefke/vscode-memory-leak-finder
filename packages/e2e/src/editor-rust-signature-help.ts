import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, QuickPick } = context
  await Editor.open('main.rs')
  try {
    await Editor.setCursor(6, 31)
    await QuickPick.executeCommand('Trigger Parameter Hints', { pressKeyOnce: true })
    await RustDevelopment.waitFor(
      context,
      `document.querySelector('.parameter-hints-widget.visible')?.textContent.includes('fn total(&self, discount_percent: u32) -> u32')`,
      'signature help for Invoice::total',
    )
    await Editor.press('Escape')
    await RustDevelopment.waitFor(context, `!document.querySelector('.parameter-hints-widget.visible')`, 'signature help to close')
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
