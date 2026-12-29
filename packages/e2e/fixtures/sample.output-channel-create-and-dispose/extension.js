const vscode = require('vscode')

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('outputChannelCreateAndDispose.run', async () => {
      const channel = vscode.window.createOutputChannel('Sample Output')
      channel.appendLine('hello world')
      // wait until the channel is registered in the window before disposing it
      await new Promise((resolve) => setTimeout(resolve, 1000))
      channel.dispose()
      await new Promise((resolve) => setTimeout(resolve, 500))
      void vscode.window.showInformationMessage('Output Channel complete')
    }),
  )
}
