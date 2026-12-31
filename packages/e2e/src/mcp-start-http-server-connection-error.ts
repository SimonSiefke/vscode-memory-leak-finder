import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, MCP, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      // nothing listens on this port, so the connection is refused
      content: JSON.stringify({ servers: { 'my-server': { type: 'http', url: 'http://127.0.0.1:9/mcp' } } }, null, 2),
      name: '.vscode/mcp.json',
    },
  ])
  await Editor.open('mcp.json')
  await MCP.startServerFromEditor()
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}

export const run = async ({ MCP, Notification }: TestContext): Promise<void> => {
  // unlike "Restart" in the editor, "Start Server" does not stop the failed server first
  await MCP.startServerFromList('my-server')
  // the code lens can still show the error of the previous start
  await new Promise((resolve) => setTimeout(resolve, 2000))
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}
