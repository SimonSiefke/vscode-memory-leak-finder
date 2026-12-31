const vscode = require('vscode')

// VS Code keeps the results of the last 128 test runs
const maxResults = 128

exports.activate = (context) => {
  const controller = vscode.tests.createTestController('test-runs', 'Test Runs')
  const item = vscode.window.createStatusBarItem('test-runs', vscode.StatusBarAlignment.Left, 1e6)
  let count = 0
  const update = () => {
    item.text = `Test runs: ${count}`
  }
  const test = controller.createTestItem('passing', 'Passing Test')
  controller.items.replace([test])
  const run = () => {
    const testRun = controller.createTestRun(new vscode.TestRunRequest([test]))
    testRun.started(test)
    testRun.passed(test, 1)
    testRun.end()
    count++
  }
  update()
  item.show()
  context.subscriptions.push(
    controller,
    item,
    vscode.commands.registerCommand('test-runs.fill', () => {
      while (count < maxResults) {
        run()
      }
      update()
    }),
    vscode.commands.registerCommand('test-runs.run', () => {
      run()
      update()
    }),
  )
}
