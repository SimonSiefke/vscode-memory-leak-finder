const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

class TabContextItem {
  constructor(label) {
    this.label = label
    this.value = `Notes about ${label}`
  }
}

class WorkspaceContextItem {
  constructor(label) {
    this.label = label
    this.value = `Status of ${label}`
  }
}

exports.activate = (context) => {
  const counts = { tab: 0, workspace: 0 }
  const waitFor = async (kind, count) => {
    for (let i = 0; i < 100 && counts[kind] < count; i++) {
      await sleep(100)
    }
    if (counts[kind] < count) {
      throw new Error(`no ${kind} context`)
    }
    await sleep(300)
  }
  const onDidChangeWorkspaceChatContext = new vscode.EventEmitter()
  const openFile = async (name) => {
    const { tab } = counts
    await vscode.window.showTextDocument(inWorkspace(name))
    await waitFor('tab', tab + 1)
  }
  context.subscriptions.push(
    onDidChangeWorkspaceChatContext,
    vscode.chat.registerChatTabContextProvider({ uri: [{ pattern: '**/*.txt' }] }, 'notes', {
      provideChatTabContext: ({ tab }) => {
        counts.tab++
        return new TabContextItem(tab.label)
      },
      resolveChatTabContext: (item) => item,
    }),
    vscode.chat.registerChatWorkspaceContextProvider('status', {
      onDidChangeWorkspaceChatContext: onDidChangeWorkspaceChatContext.event,
      provideWorkspaceChatContext: () => {
        counts.workspace++
        return [new WorkspaceContextItem('workspace')]
      },
    }),
    vscode.commands.registerCommand('chat-tab-and-workspace-context.run', async () => {
      try {
        await openFile('a.txt')
        await openFile('b.txt')
        const { workspace } = counts
        onDidChangeWorkspaceChatContext.fire()
        await waitFor('workspace', workspace + 1)
        void vscode.window.showInformationMessage('Chat Context: complete')
      } catch (error) {
        void vscode.window.showErrorMessage(`Chat Context: failed: ${error.message}`)
      }
    }),
  )
  void vscode.window.showInformationMessage('Chat Context: ready')
}
