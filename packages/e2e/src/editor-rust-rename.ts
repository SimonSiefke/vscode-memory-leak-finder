import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.open('models.rs')
  try {
    await Editor.setCursor(42, 12)
    await Editor.rename('net_amount')
    await Editor.shouldContainText('pub fn net_amount(&self) -> u32')
    await Editor.shouldContainText('apply_discount(self.net_amount(), discount_percent)')
    await Editor.rename('subtotal')
    await Editor.shouldContainText('pub fn subtotal(&self) -> u32')
    await Editor.shouldContainText('apply_discount(self.subtotal(), discount_percent)')
  } finally {
    // The rename also edited main.rs and lib.rs; saving keeps the files unchanged on disk.
    await Editor.saveAll()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
