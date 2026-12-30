const vscode = require('vscode')

const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const createNotebook = (index) => ({
  cells: [
    {
      cell_type: 'code',
      execution_count: 1,
      metadata: {},
      outputs: [{ name: 'stdout', output_type: 'stream', text: [`output of notebook ${index}\n`] }],
      source: [`print("output of notebook ${index}")`],
    },
  ],
  metadata: { language_info: { name: 'python' } },
  nbformat: 4,
  nbformat_minor: 2,
})

const waitUntil = async (condition, message) => {
  for (let i = 0; i < 300; i++) {
    if (condition()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(message)
}

exports.activate = (context) => {
  let index = 0
  context.subscriptions.push(
    vscode.chat.createChatParticipant('chat-notebook-output.participant', async (_request, _context, stream) => {
      stream.markdown('done')
    }),
    // the chat needs a default model
    vscode.lm.registerLanguageModelChatProvider('copilot', {
      provideLanguageModelChatInformation: async () => [
        {
          id: 'test-model',
          name: 'test-model',
          family: 'test',
          version: '1.0.0',
          maxInputTokens: 100,
          maxOutputTokens: 100,
          isDefault: true,
          isUserSelectable: true,
          capabilities: { toolCalling: true, imageInput: true },
        },
      ],
      provideLanguageModelChatResponse: async () => undefined,
      provideTokenCount: async () => 1,
    }),
    vscode.commands.registerCommand('chat-notebook-output.attach', async () => {
      index++
      const uri = inWorkspace(`notebook-${index}.ipynb`)
      await vscode.workspace.fs.writeFile(uri, Buffer.from(JSON.stringify(createNotebook(index), null, 2) + '\n'))
      // a new chat has no attachments of the round before
      await vscode.commands.executeCommand('workbench.action.chat.newLocalChat')
      await vscode.commands.executeCommand('vscode.openWith', uri, 'jupyter-notebook')
      await waitUntil(
        () =>
          vscode.window.activeNotebookEditor?.notebook.uri.toString() === uri.toString() &&
          !vscode.window.activeNotebookEditor.selection.isEmpty,
        'notebook did not open',
      )
      await vscode.commands.executeCommand('notebook.cellOutput.addToChat')
      void vscode.window.showInformationMessage(`Chat Notebook Output: attached ${index}`)
    }),
  )
  void vscode.window.showInformationMessage('Chat Notebook Output: ready')
}
