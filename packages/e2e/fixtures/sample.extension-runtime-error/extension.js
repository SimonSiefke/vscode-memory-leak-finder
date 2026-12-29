const vscode = require('vscode')

exports.activate = async (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('extension-runtime-error.throw', () => {
      setTimeout(() => {
        throw new Error('sample runtime error')
      }, 0)
    }),
  )
}
