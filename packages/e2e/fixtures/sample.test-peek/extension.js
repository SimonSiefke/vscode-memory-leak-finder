const vscode = require('vscode')

exports.activate = (context) => {
  const controller = vscode.tests.createTestController('test-peek', 'Test Peek')
  const item = vscode.window.createStatusBarItem('test-peek', vscode.StatusBarAlignment.Left, 1e6)
  item.name = 'Test Peek'
  item.text = 'Test ready'
  item.show()
  context.subscriptions.push(
    controller,
    item,
    vscode.commands.registerCommand('test-peek.run', () => {
      const { document } = vscode.window.activeTextEditor
      const range = document.lineAt(0).range
      const test = controller.createTestItem('failing', 'Failing Test', document.uri)
      test.range = range
      controller.items.replace([test])
      const run = controller.createTestRun(new vscode.TestRunRequest([test]))
      const message = new vscode.TestMessage('expected 1 to be 2')
      message.location = new vscode.Location(document.uri, range)
      run.started(test)
      run.failed(test, message, 1)
      run.end()
      item.text = 'Test failed'
    }),
  )
}
