import type { TestContext } from '../../e2e/types.ts'

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.focusComposer()
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.openSessionFilterMenu()
  await AgentsWindow.closeSessionFilterMenu()
}
