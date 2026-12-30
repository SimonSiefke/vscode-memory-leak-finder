import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Panel, Terminal } = context
  try {
    await RustDevelopment.runInTerminal(context, ['test'])
    await Terminal.shouldContainText('test result: ok. 2 passed', 120_000)
  } finally {
    await Terminal.killAll()
    await Panel.hide()
  }
}

export const teardown = RustDevelopment.teardown
