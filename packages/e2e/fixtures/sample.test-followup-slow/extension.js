const vscode = require('vscode')

exports.activate = (context) => {
  const controller = vscode.tests.createTestController('test-followup-slow', 'Test Followup Slow')
  const item = vscode.window.createStatusBarItem('state', vscode.StatusBarAlignment.Left, 1e6)
  item.text = 'idle'
  item.show()
  context.subscriptions.push(
    controller,
    item,
    vscode.tests.registerTestFollowupProvider({
      async provideFollowup() {
        item.text = 'loading'
        await new Promise((resolve) => setTimeout(resolve, 3000))
        item.text = 'idle'
        // plain command objects are not counted by the measures, functions are
        const fixTest = () => {
          item.text = 'fixed'
        }
        return [{ title: 'Fix test', command: 'test-followup-slow.run', arguments: [fixTest] }]
      },
    }),
    vscode.commands.registerCommand('test-followup-slow.run', () => {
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
    }),
  )
}
