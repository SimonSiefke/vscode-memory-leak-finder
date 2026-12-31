import type { TestContext } from '../types.ts'

export const skip = 1

// The agent host always opens this inspector port when running from sources.
const inspectPort = 5878
const message = 'Run in terminal: exit 0'

export const setup = async ({ AgentsWindow, ExternalRuntime }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.selectNoWorkspace()
  await ExternalRuntime.attachExternalRuntime({ command: 'agentHostMain', inspectPort })
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.sendNewChat(message)
  await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.')
  // The next command needs a new shell because the previous one exited.
  await AgentsWindow.sendMessage('Run in terminal: echo hello')
  await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.', 2)
  await AgentsWindow.deleteChat(message)
  await AgentsWindow.newChat()
}
