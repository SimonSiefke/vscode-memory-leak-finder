import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Panel, Task, Terminal }: TestContext): Promise<void> => {
  try {
    await Task.run('cargo build inventory', false)
    await Terminal.shouldContainText(/Finished\s+`dev`\s+profile/, 120_000)
  } finally {
    await Terminal.killAll()
    await Panel.hide()
  }
}

export const teardown = RustDevelopment.teardown
