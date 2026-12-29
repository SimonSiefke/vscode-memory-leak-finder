import type { TestContext } from '../types.ts'

export const skip = 1

const message = `Run in terminal: echo agents-terminal-${Date.now()}`

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.selectNoWorkspace()
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.sendNewChat(message)
  await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.')
  await AgentsWindow.shouldHaveTerminalCommands(1)
  await AgentsWindow.deleteChatAndUndo(message)
  await AgentsWindow.openChat(message)
  await AgentsWindow.shouldHaveTerminalCommands(1)
  // The restored chat can still run commands.
  await AgentsWindow.sendMessage('Run in terminal: echo hello')
  await AgentsWindow.shouldHaveTerminalCommands(2)
  await AgentsWindow.deleteChat(message)
  await AgentsWindow.newChat()
}
