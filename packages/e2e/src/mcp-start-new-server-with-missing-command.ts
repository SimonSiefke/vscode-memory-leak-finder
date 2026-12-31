import type { TestContext } from '../types.ts'

export const skip = 1

const getConfig = (name: string): string => {
  return JSON.stringify({ servers: { [name]: { command: 'this-command-does-not-exist' } } }, null, 2)
}

export const setup = async ({ Editor, MCP, Notification, SideBar, Workspace }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await Workspace.setFiles([{ content: getConfig('first-server'), name: '.vscode/mcp.json' }])
  await Editor.open('mcp.json')
  await MCP.startServerFromEditor({ allowRestart: false })
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}

export const run = async ({ MCP, Notification, Workspace }: TestContext): Promise<void> => {
  // a new server each time: a start of the same server would wait for the previous failed start
  await Workspace.add({ content: getConfig(`server-${Date.now()}`), name: '.vscode/mcp.json' })
  // the new server has not failed yet, so its code lens is called "Start" and not "Restart"
  await MCP.startServerFromEditor({ allowRestart: false })
  await MCP.shouldHaveServerErrorInEditor()
  await Notification.closeAll({ force: true })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
