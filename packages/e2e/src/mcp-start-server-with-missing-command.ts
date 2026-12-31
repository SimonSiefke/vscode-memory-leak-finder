import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, MCP, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: JSON.stringify({ servers: { 'my-server': { command: 'this-command-does-not-exist' } } }, null, 2),
      name: '.vscode/mcp.json',
    },
  ])
  await Editor.open('mcp.json')
  await MCP.startServerFromEditor()
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}

export const run = async ({ MCP, Notification }: TestContext): Promise<void> => {
  await MCP.startServerFromEditor()
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}
