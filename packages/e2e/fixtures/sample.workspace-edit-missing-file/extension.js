const vscode = require('vscode')

const PREFIX = 'Workspace Edit Missing File'

let next = 0

// edits one existing file and one file that does not exist, for example because it has been deleted in the meantime
const apply = async () => {
  const folder = vscode.workspace.workspaceFolders?.[0]
  if (!folder) throw new Error('Expected an open workspace folder')
  next++
  const existing = vscode.Uri.joinPath(folder.uri, `file-${next}.txt`)
  const missing = vscode.Uri.joinPath(folder.uri, `missing-${next}.txt`)
  await vscode.workspace.fs.stat(existing)
  const edit = new vscode.WorkspaceEdit()
  edit.insert(existing, new vscode.Position(0, 0), 'changed ')
  edit.insert(missing, new vscode.Position(0, 0), 'changed ')
  let applied = false
  try {
    applied = await vscode.workspace.applyEdit(edit)
  } catch {
    // depends on the version whether the edit is rejected or not applied
  }
  if (applied) throw new Error('Expected that the edit is not applied')
  return next
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('workspace-edit-missing-file.apply', async () => {
      try {
        const count = await apply()
        void vscode.window.showInformationMessage(`${PREFIX}: edit ${count} not applied`)
      } catch (error) {
        void vscode.window.showErrorMessage(`${PREFIX}: failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }),
  )
}
