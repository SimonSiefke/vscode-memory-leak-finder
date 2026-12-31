const vscode = require('vscode')

const notebookType = 'vmlf-cell-symbols-notebook'

const provideDocumentSymbols = (document) => {
  const { range } = document.lineAt(0)
  return ['first symbol', 'second symbol'].map((name) => new vscode.DocumentSymbol(name, '', vscode.SymbolKind.Function, range, range))
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider({ language: 'plaintext', notebookType }, { provideDocumentSymbols }),
    vscode.workspace.registerNotebookSerializer(notebookType, {
      deserializeNotebook: () => new vscode.NotebookData([new vscode.NotebookCellData(vscode.NotebookCellKind.Code, 'cell', 'plaintext')]),
      serializeNotebook: () => new Uint8Array(),
    }),
    vscode.commands.registerCommand('notebook-cell-symbols.ready', () =>
      vscode.window.showInformationMessage('Notebook cell symbols are ready'),
    ),
  )
}
