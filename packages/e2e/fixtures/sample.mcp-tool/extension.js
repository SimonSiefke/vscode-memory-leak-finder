const vscode = require('vscode')
const { join } = require('node:path')

const findTool = () => vscode.lm.tools.find((tool) => tool.name.endsWith('sample_greet'))

const startServer = async () => {
  // only servers that are already registered are started, and the extension host receives the tools a bit later
  for (let i = 0; i < 18 && !findTool(); i++) {
    await vscode.commands.executeCommand('workbench.mcp.startServer', '*', { waitForLiveTools: true })
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

exports.activate = (context) => {
  const server = new vscode.McpStdioServerDefinition('Mcp Tool Sample', process.execPath, [join(__dirname, 'server.js')], {
    ELECTRON_RUN_AS_NODE: '1',
  })
  const callTool = async () => {
    if (!findTool()) {
      await startServer()
    }
    const result = await vscode.lm.invokeTool(findTool().name, { input: { name: 'world' }, toolInvocationToken: undefined })
    void vscode.window.showInformationMessage(`Tool result: ${result.content[0].value}`)
  }
  context.subscriptions.push(
    vscode.lm.registerMcpServerDefinitionProvider('mcp-tool-sample', {
      provideMcpServerDefinitions: () => [server],
    }),
    vscode.commands.registerCommand('mcpToolSample.callTool', callTool),
  )
}
