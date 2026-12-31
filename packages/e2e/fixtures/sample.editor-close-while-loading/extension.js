const vscode = require('vscode')

const { executeCommand } = vscode.commands

const getUri = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)

const openers = [
  () => executeCommand('vscode.open', getUri('notebook-1.ipynb')),
  () => executeCommand('vscode.open', getUri('image.svg')),
  () => executeCommand('vscode.open', getUri('large.ts')),
  () => executeCommand('vscode.diff', getUri('notebook-1.ipynb'), getUri('notebook-2.ipynb')),
  () => executeCommand('vscode.diff', getUri('large.ts'), getUri('large-2.ts')),
  () => executeCommand('markdown.showPreview', getUri('readme.md')),
  () => executeCommand('workbench.action.openSettings2'),
  () => executeCommand('workbench.action.openGlobalKeybindings'),
  () => executeCommand('workbench.action.showRuntimeExtensions'),
  () => executeCommand('workbench.action.openWalkthrough'),
]

const wait = (delay) => new Promise((resolve) => setTimeout(resolve, delay))

// the markdown preview opens in the column of the active text editor, which is reported with a delay after the split
const waitForSideEditor = async () => {
  for (let i = 0; i < 500; i++) {
    if (vscode.window.activeTextEditor?.viewColumn === vscode.ViewColumn.Two) {
      return
    }
    await wait(10)
  }
  throw new Error('editor was not split')
}

const waitForSideTab = async (index) => {
  for (let i = 0; i < 500; i++) {
    const group = vscode.window.tabGroups.all.find((group) => group.viewColumn === vscode.ViewColumn.Two)
    if (group && group.tabs.length > 1) {
      return group
    }
    await wait(10)
  }
  throw new Error(`editor ${index} did not open`)
}

exports.activate = (context) => {
  let closed = 0
  const item = vscode.window.createStatusBarItem('editorFixture', vscode.StatusBarAlignment.Left, 100)
  item.text = `Editors closed: ${closed}`
  item.show()
  const openAndClose = async () => {
    // opens the editors in a tab instead of a modal overlay
    await vscode.workspace.getConfiguration('workbench.editor').update('useModal', 'off', vscode.ConfigurationTarget.Workspace)
    try {
      for (let i = 0; i < openers.length; i++) {
        await executeCommand('workbench.action.splitEditorRight')
        await waitForSideEditor()
        // not awaited, so that the editor is closed while it is still loading
        Promise.resolve(openers[i]()).catch(() => {})
        const group = await waitForSideTab(i)
        await vscode.window.tabGroups.close(group)
      }
      // work that is still running keeps the closed editors alive until it is done
      await wait(3000)
      closed++
      item.text = `Editors closed: ${closed}`
    } catch (error) {
      item.text = `${error}`
    }
  }
  context.subscriptions.push(item, vscode.commands.registerCommand('editorFixture.openAndClose', openAndClose))
}
