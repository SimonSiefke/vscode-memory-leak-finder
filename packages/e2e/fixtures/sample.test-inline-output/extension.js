const vscode = require('vscode')

// VS Code keeps the results of the last 128 test runs
const maxResults = 128

exports.activate = (context) => {
  const controller = vscode.tests.createTestController('test-inline-output', 'Test Inline Output')
  let count = 0
  const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, 'file.txt')
  const range = new vscode.Range(0, 0, 0, 1)
  const test = controller.createTestItem('passing', 'Passing Test', uri)
  test.range = range
  controller.items.replace([test])
  const run = () => {
    count++
    const testRun = controller.createTestRun(new vscode.TestRunRequest([test]))
    testRun.started(test)
    testRun.appendOutput(`output-${count}`, new vscode.Location(uri, range), test)
    testRun.passed(test, 1)
    testRun.end()
  }
  context.subscriptions.push(
    controller,
    vscode.commands.registerCommand('test-inline-output.fill', () => {
      while (count < maxResults) {
        run()
      }
    }),
    vscode.commands.registerCommand('test-inline-output.run', run),
  )
}
