const vscode = require('vscode')

const showNotificationStorm = () => {
  // Send 50 notifications. Don't await them: the promise only settles when a
  // notification is dismissed, which would show them one at a time.
  for (let i = 1; i <= 50; i++) {
    void vscode.window.showInformationMessage(`Notification ${i} of 50`)
  }
}

exports.activate = () => {
  vscode.commands.registerCommand('extension.notificationStorm', showNotificationStorm)
}
