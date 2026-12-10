import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, Suggest } = context
  await Editor.open('completion.rs')
  try {
    await Editor.setCursor(5, 1)
    await Editor.type('    let discounted = apply_disc')
    await RustDevelopment.openSuggest(context)
    const label = await RustDevelopment.waitForSuggestion(context, /^apply_discount/)
    await Suggest.accept(label)
    // Accepting the flyimport completion adds the missing use declaration.
    await Editor.shouldContainText('use crate::{models::Invoice, pricing::apply_discount};')
  } finally {
    await RustDevelopment.revertAndClose(context)
  }
}

export const teardown = RustDevelopment.teardown
