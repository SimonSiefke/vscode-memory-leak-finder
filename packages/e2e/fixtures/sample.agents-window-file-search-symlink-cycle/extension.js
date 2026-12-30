const vscode = require('vscode')
const fs = require('node:fs/promises')
const path = require('node:path')

// Addresses a local folder through the agent host file system, the way the
// Agents window addresses a remote agent host workspace. The `_ah` query is
// `{"scheme":"file"}` as url-safe base64.
const agentHostUri = (fsPath) =>
  vscode.Uri.from({ scheme: 'vscode-agent-host', authority: 'local', path: fsPath, query: '_ah=eyJzY2hlbWUiOiJmaWxlIn0' })

// Readers poll this file while the command runs. Publish only complete JSON.
const publishJson = async (file, value) => {
  const temporary = `${file}.tmp`
  await fs.writeFile(temporary, JSON.stringify(value))
  await fs.rename(temporary, file)
}

// The local agent host registers its file system authority after startup.
const waitForAgentHostFileSystem = async (folder, timeout) => {
  const deadline = Date.now() + timeout
  while (true) {
    try {
      await vscode.workspace.fs.stat(agentHostUri(folder))
      return
    } catch (error) {
      if (Date.now() >= deadline) throw new Error(`Agent host file system is not available: ${error}`)
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
}

// The same query the Copilot ignore service runs on workspace folders:
// no excludes and no result limit.
const searchRepositories = async (folder, timeout) => {
  const cancellation = new vscode.CancellationTokenSource()
  const timer = setTimeout(() => cancellation.cancel(), timeout)
  const start = Date.now()
  try {
    const uris = await vscode.workspace.findFiles(
      new vscode.RelativePattern(agentHostUri(folder), '**/.git/HEAD'),
      null,
      undefined,
      cancellation.token,
    )
    return {
      status: cancellation.token.isCancellationRequested ? 'timeout' : 'completed',
      duration: Date.now() - start,
      schemes: [...new Set(uris.map((uri) => uri.scheme))],
      paths: uris.map((uri) => uri.path),
    }
  } catch (error) {
    return {
      status: cancellation.token.isCancellationRequested ? 'timeout' : 'error',
      duration: Date.now() - start,
      error: String(error),
    }
  } finally {
    clearTimeout(timer)
    cancellation.dispose()
  }
}

exports.activate = (context) => {
  const parent = path.resolve(context.extensionPath, '../../../../.vscode-test-workspace')
  context.subscriptions.push(
    vscode.commands.registerCommand('agentsFileSearchProbe.run', async () => {
      const root = (await fs.readFile(path.join(parent, '.agents-file-search-fixture-root'), 'utf8')).trim()
      if (!root.startsWith(parent + path.sep)) throw new Error('Fixture workspace must be isolated')
      const { timeout } = JSON.parse(await fs.readFile(path.join(root, 'request.json'), 'utf8'))
      let result
      try {
        await waitForAgentHostFileSystem(root, 30_000)
        result = {
          control: await searchRepositories(path.join(root, 'plain'), timeout),
          cycle: await searchRepositories(path.join(root, 'cycle'), timeout),
        }
      } catch (error) {
        result = { error: String(error) }
      }
      await publishJson(path.join(root, 'result.json'), result)
    }),
  )
}
