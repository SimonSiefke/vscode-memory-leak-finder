import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async (context: TestContext): Promise<void> => {
  const { Editor, Panel, Terminal } = context
  await Editor.open('lib.rs')
  try {
    await RustDevelopment.clickCodeLens(context, RustDevelopment.codeLens.runTests)
    await Terminal.shouldContainText('test result: ok. 2 passed', 120_000)
  } finally {
    await Terminal.killAll()
    await Panel.hide()
    await Editor.closeAll()
  }
}

export const teardown = RustDevelopment.teardown
