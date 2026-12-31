import type { TestContext } from '../types.ts'

export const skip = 1

// The agent host always opens this inspector port when running from sources.
const inspectPort = 5878
const command = `!echo agents-terminal-${Date.now()}`

export const setup = async ({ AgentsWindow, ExternalRuntime }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.selectNoWorkspace()
  await ExternalRuntime.attachExternalRuntime({ command: 'agentHostMain', inspectPort })
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.sendNewChat(command)
  await AgentsWindow.shouldHaveTerminalCommands(1)
  await AgentsWindow.deleteChat(command.slice(1))
  await AgentsWindow.newChat()
}
