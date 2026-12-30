import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor, Outline, SideBar }: TestContext): Promise<void> => {
  await Editor.open('pricing.rs')
  try {
    await Outline.focus()
    await Outline.shouldHaveSymbols(['apply_discount', 'discount_amount'])
    await Outline.select('discount_amount')
    await Editor.shouldHaveActiveLineNumber(5)
  } finally {
    await SideBar.hide()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
