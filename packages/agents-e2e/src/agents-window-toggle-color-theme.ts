import type { TestContext } from '../../e2e/types.ts'

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.focusComposer()
}

export const run = async ({ View }: TestContext): Promise<void> => {
  await View.toggleTheme('light')
  await View.toggleTheme('dark')
}
