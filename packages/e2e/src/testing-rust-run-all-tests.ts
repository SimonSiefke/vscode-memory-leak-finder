import * as RustDevelopment from '../helpers/rustDevelopment.ts'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

export const setup = RustDevelopment.setup

export const run = async ({ Panel, QuickPick, SideBar, Terminal, Testing }: TestContext): Promise<void> => {
  try {
    await Testing.focusOnTestExplorerView()
    await QuickPick.executeCommand('Test: Run All Tests')
    await Testing.shouldHaveSummary('2/2', 120_000)
    await Testing.clearAllResults()
  } finally {
    await Terminal.killAll()
    await Panel.hide()
    await SideBar.hide()
  }
}

export const teardown = RustDevelopment.teardown
