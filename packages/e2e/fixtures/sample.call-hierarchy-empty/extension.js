const vscode = require('vscode')

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.languages.registerCallHierarchyProvider('plaintext', {
      prepareCallHierarchy() {
        return []
      },
      provideCallHierarchyIncomingCalls() {
        return []
      },
      provideCallHierarchyOutgoingCalls() {
        return []
      },
    }),
  )
}
