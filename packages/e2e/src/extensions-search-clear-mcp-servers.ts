import type { TestContext } from '../types.ts'

export const skip = 1

const serverName = 'my-mcp-server'

export const setup = async ({ Editor, Extensions, MCP, SideBar, Workspace }: TestContext): Promise<void> => {
  await SideBar.hide()
  await Editor.closeAll()
  await MCP.removeAllServers()
  // the server only needs to be listed, it is never started
  await Workspace.setFiles([
    {
      content: JSON.stringify({ servers: { [serverName]: { command: 'this-command-does-not-exist' } } }, null, 2),
      name: '.vscode/mcp.json',
    },
  ])
  await Extensions.show()
  await Extensions.search('')
  await Extensions.shouldHaveMcpItem({ name: serverName })
}

export const run = async ({ Extensions }: TestContext): Promise<void> => {
  // searching replaces the installed views, clearing the search creates them again
  await Extensions.search('@builtin html')
  await Extensions.first.shouldBe('HTML Language Basics')
  await Extensions.search('')
  await Extensions.shouldHaveMcpItem({ name: serverName })
}
