import type { TestContext } from '../types.ts'

export const skip = 1

const first = '!echo first-chat'
const second = '!echo second-chat'

export const setup = async ({ AgentsWindow }: TestContext): Promise<void> => {
  await AgentsWindow.newChat()
  await AgentsWindow.selectNoWorkspace()
}

export const run = async ({ AgentsWindow }: TestContext): Promise<void> => {
  // start page
  await AgentsWindow.setSessionOptionsVisible(false)
  await AgentsWindow.setSessionOptionsVisible(true)
  await AgentsWindow.openAddContextPicker()
  await AgentsWindow.closeAddContextPicker()
  // two chats
  await AgentsWindow.sendNewChat(first)
  await AgentsWindow.shouldHaveTerminalCommands(1)
  await AgentsWindow.newChat()
  await AgentsWindow.sendNewChat(second)
  await AgentsWindow.shouldHaveTerminalCommands(1)
  await AgentsWindow.openChatWithTerminalCommand(first.slice(1))
  await AgentsWindow.openChatWithTerminalCommand(second.slice(1))
  // views around the chat
  await AgentsWindow.setSidePanelVisible(true)
  await AgentsWindow.setSidePanelVisible(false)
  await AgentsWindow.setPanelVisible(true)
  await AgentsWindow.setPanelVisible(false)
  await AgentsWindow.setSideBarVisible(false)
  await AgentsWindow.setSideBarVisible(true)
  await AgentsWindow.openFindSession()
  await AgentsWindow.closeFindSession()
  await AgentsWindow.openSessionFilterMenu()
  await AgentsWindow.closeSessionFilterMenu()
  // back to the start
  await AgentsWindow.deleteChat(first.slice(1))
  await AgentsWindow.deleteChat(second.slice(1))
  await AgentsWindow.newChat()
}
