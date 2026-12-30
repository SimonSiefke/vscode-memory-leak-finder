const vscode = require('vscode')

exports.activate = () => {
  void vscode.window.showInformationMessage('Message from source B')
}
