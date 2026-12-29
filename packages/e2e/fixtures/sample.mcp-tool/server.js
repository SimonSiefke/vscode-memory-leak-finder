// a minimal mcp server with one tool that doesn't need a confirmation
const { createInterface } = require('node:readline')

const getResult = ({ method, params }) => {
  switch (method) {
    case 'initialize':
      return {
        capabilities: { tools: {} },
        protocolVersion: params.protocolVersion,
        serverInfo: { name: 'mcp-tool-sample', version: '0.0.1' },
      }
    case 'tools/list':
      return {
        tools: [
          {
            annotations: { readOnlyHint: true },
            description: 'Greets someone',
            inputSchema: { properties: { name: { type: 'string' } }, type: 'object' },
            name: 'sample_greet',
          },
        ],
      }
    case 'tools/call':
      return { content: [{ text: `Hello ${params.arguments.name}`, type: 'text' }] }
    default:
      return {}
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line)
  if (message.id !== undefined && message.method) {
    process.stdout.write(JSON.stringify({ id: message.id, jsonrpc: '2.0', result: getResult(message) }) + '\n')
  }
})
