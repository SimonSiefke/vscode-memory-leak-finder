import type { TestContext } from '../../e2e/types.ts'

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.focusComposer()
  await AgentsWindow.setSidePanelVisible(false)
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.setSidePanelVisible(true)
  await AgentsWindow.setSidePanelVisible(false)
}
