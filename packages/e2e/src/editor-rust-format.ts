import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.open('format.rs')
  try {
    await Editor.shouldHaveText('pub fn   badly_formatted( a:u32,b :u32)->u32{a+b}')
    await Editor.format()
    await Editor.shouldHaveText(`pub fn badly_formatted(a: u32, b: u32) -> u32 {
    a + b
}`)
    await Editor.undo()
    await Editor.shouldHaveText('pub fn   badly_formatted( a:u32,b :u32)->u32{a+b}')
  } finally {
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
