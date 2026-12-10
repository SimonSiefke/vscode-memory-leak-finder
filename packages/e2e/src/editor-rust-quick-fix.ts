import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, QuickPick } = context
  await Editor.open('completion.rs')
  try {
    await Editor.setCursor(5, 1)
    await Editor.type('    let discounted = apply_discount(1, 2);')
    await Editor.setCursor(5, 22)
    await QuickPick.executeCommand('Quick Fix...')
    await Editor.selectRefactor('Import `crate::pricing::apply_discount`')
    await Editor.shouldContainText('use crate::{models::Invoice, pricing::apply_discount};')
  } finally {
    await RustDevelopment.revertAndClose(context)
  }
}

export const teardown = RustDevelopment.teardown
