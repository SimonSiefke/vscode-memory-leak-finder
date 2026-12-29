const vscode = require('vscode')

exports.activate = (context) => {
  // each line that starts with "define <word>" is a definition of the word
  const provideDefinition = (document, position) => {
    const range = document.getWordRangeAtPosition(position)
    if (!range) {
      return []
    }
    const prefix = `define ${document.getText(range)}`
    return Array.from({ length: document.lineCount }, (_, i) => document.lineAt(i))
      .filter((line) => line.text === prefix)
      .map((line) => new vscode.Location(document.uri, new vscode.Range(line.lineNumber, 7, line.lineNumber, line.text.length)))
  }
  context.subscriptions.push(vscode.languages.registerDefinitionProvider('plaintext', { provideDefinition }))
}
