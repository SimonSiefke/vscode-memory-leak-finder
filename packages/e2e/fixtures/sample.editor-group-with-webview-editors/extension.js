const vscode = require('vscode')

const { executeCommand } = vscode.commands

const getUri = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const html = '<!DOCTYPE html><html><body><h1>Fixture</h1></body></html>'

const extensionId = 'memory-leak-fixtures.editor-group-with-webview-editors'

const openers = {
  text: () => executeCommand('vscode.open', getUri('a.fixture-text')),
  readonly: () => executeCommand('vscode.open', getUri('a.fixture-readonly')),
  customDiff: () => executeCommand('vscode.diff', getUri('a.fixture-text'), getUri('b.fixture-text')),
  webview: () => {
    const panel = vscode.window.createWebviewPanel('groupFixture.panel', 'Fixture Panel', vscode.ViewColumn.Two, {})
    panel.webview.html = html
  },
  extension: () => executeCommand('extension.open', extensionId),
  merge: () =>
    executeCommand('_open.mergeEditor', {
      base: getUri('base.txt'),
      input1: { uri: getUri('input-1.txt'), title: 'Input 1' },
      input2: { uri: getUri('input-2.txt'), title: 'Input 2' },
      output: getUri('output.txt'),
    }),
  interactive: () => executeCommand('interactive.open'),
  terminal: () => {
    vscode.window.createTerminal({ location: { viewColumn: vscode.ViewColumn.Two }, name: 'fixture' })
  },
}

// a workspace file names the editors to open
const getNames = async () => {
  const content = await vscode.workspace.fs.readFile(getUri('editors.json'))
  return JSON.parse(new TextDecoder().decode(content))
}

const wait = (delay) => new Promise((resolve) => setTimeout(resolve, delay))

const getSideGroup = () => vscode.window.tabGroups.all.find((group) => group.viewColumn === vscode.ViewColumn.Two)

const waitFor = async (condition, message) => {
  for (let i = 0; i < 1000; i++) {
    if (condition()) {
      return
    }
    await wait(10)
  }
  throw new Error(message)
}

exports.activate = (context) => {
  let closed = 0
  const item = vscode.window.createStatusBarItem('groupFixture', vscode.StatusBarAlignment.Left, 100)
  item.text = `Groups closed: ${closed}`
  item.show()
  const openAndClose = async () => {
    try {
      // opens the editors in a tab instead of a modal overlay
      await vscode.workspace.getConfiguration('workbench.editor').update('useModal', 'off', vscode.ConfigurationTarget.Workspace)
      await executeCommand('workbench.action.splitEditorRight')
      await waitFor(() => vscode.window.activeTextEditor?.viewColumn === vscode.ViewColumn.Two, 'editor was not split')
      for (const name of await getNames()) {
        const count = getSideGroup().tabs.length
        item.text = `Opening ${name}`
        // not awaited, since some commands only return after the editor was closed
        Promise.resolve(openers[name]()).catch((error) => {
          item.text = `${name}: ${error}`
        })
        await waitFor(() => getSideGroup().tabs.length > count, `${name} did not open`)
        // the editor finishes loading
        await wait(500)
      }
      item.text = 'Closing group'
      await vscode.window.tabGroups.close(getSideGroup())
      await waitFor(() => !getSideGroup(), 'group did not close')
      // work that is still running keeps the closed editors alive until it is done
      await wait(3000)
      closed++
      item.text = `Groups closed: ${closed}`
    } catch (error) {
      item.text = `${error}`
    }
  }
  context.subscriptions.push(
    item,
    vscode.commands.registerCommand('groupFixture.openAndClose', openAndClose),
    vscode.window.registerCustomEditorProvider('groupFixture.text', {
      resolveCustomTextEditor(document, panel) {
        panel.webview.html = html
      },
    }),
    vscode.window.registerCustomEditorProvider('groupFixture.readonly', {
      openCustomDocument(uri) {
        return { uri, dispose() {} }
      },
      resolveCustomEditor(document, panel) {
        panel.webview.html = html
      },
    }),
  )
}
