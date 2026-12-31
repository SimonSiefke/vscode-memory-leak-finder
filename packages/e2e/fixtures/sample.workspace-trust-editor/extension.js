const vscode = require('vscode')

const getTabs = () => {
  return vscode.window.tabGroups.all.flatMap((group) => group.tabs.map((tab) => tab.label))
}

exports.activate = (context) => {
  // the command is hidden in the command palette when vscode runs with --disable-workspace-trust
  const open = async () => {
    // opens the editor in a tab instead of a modal overlay
    const config = vscode.workspace.getConfiguration('workbench.editor')
    await config.update('useModal', 'off', vscode.ConfigurationTarget.Workspace)
    await vscode.commands.executeCommand('workbench.trust.manage')
    for (let i = 0; i < 100 && !getTabs().includes('Workspace Trust'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    void vscode.window.showInformationMessage('Opened workspace trust editor')
  }
  context.subscriptions.push(vscode.commands.registerCommand('workspaceTrustFixture.open', open))
}
