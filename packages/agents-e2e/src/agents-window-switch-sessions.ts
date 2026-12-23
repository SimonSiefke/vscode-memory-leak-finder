import type { TestContext } from '../../e2e/types.ts'

const stamp = Date.now()
const first = `Agents switch first ${stamp}`
const second = `Agents switch second ${stamp}`

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  for (const title of [first, second]) {
    await AgentsWindow.newChat()
    await AgentsWindow.selectNoWorkspace()
    await AgentsWindow.sendNewChat(title)
    await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.')
  }
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.openChat(first)
  await AgentsWindow.openChat(second)
}

export const teardown = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.deleteChat(first)
  await AgentsWindow.deleteChat(second)
}
