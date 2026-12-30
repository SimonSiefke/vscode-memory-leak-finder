const vscode = require('vscode')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let current = ''
const execute = async (id, ...args) => {
  current = id
  await vscode.commands.executeCommand(id, ...args)
  await sleep(150)
}
const inWorkspace = (name) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, name)
const show = (name, options) => vscode.window.showTextDocument(inWorkspace(name), { preview: false, ...options })
const update = async (section, value) => {
  await vscode.workspace.getConfiguration().update(section, value, vscode.ConfigurationTarget.Workspace)
  await sleep(150)
}

const steps = {
  configuration: async () => {
    await update('editor.fontSize', 15)
    await update('editor.fontSize', undefined)
  },
  editors: async () => {
    await show('a.txt')
    await execute('workbench.action.splitEditor')
    await show('b.txt', { viewColumn: vscode.ViewColumn.Two })
    await execute('workbench.action.editorLayoutTwoByTwoGrid')
    await execute('workbench.action.toggleMaximizeEditorGroup')
    await execute('workbench.action.toggleMaximizeEditorGroup')
    await execute('workbench.action.pinEditor')
    await execute('workbench.action.unpinEditor')
    await execute('workbench.action.lockEditorGroup')
    await execute('workbench.action.editorLayoutSingle')
    await execute('workbench.action.closeAllGroups')
  },
  files: async () => {
    const created = inWorkspace('created.txt')
    const renamed = inWorkspace('renamed.txt')
    const create = new vscode.WorkspaceEdit()
    create.createFile(created, { contents: new TextEncoder().encode('created') })
    await vscode.workspace.applyEdit(create)
    await show('created.txt')
    const rename = new vscode.WorkspaceEdit()
    rename.renameFile(created, renamed)
    await vscode.workspace.applyEdit(rename)
    await sleep(200)
    const change = new vscode.WorkspaceEdit()
    change.insert(renamed, new vscode.Position(0, 0), 'changed ')
    await vscode.workspace.applyEdit(change)
    await vscode.workspace.saveAll()
    const remove = new vscode.WorkspaceEdit()
    remove.deleteFile(renamed)
    await vscode.workspace.applyEdit(remove)
    await sleep(300)
    await execute('workbench.action.closeAllEditors')
  },
  history: async () => {
    await show('a.txt')
    await show('b.txt')
    await execute('workbench.action.navigateBack')
    await execute('workbench.action.navigateForward')
    await execute('workbench.action.closeActiveEditor')
    await execute('workbench.action.reopenClosedEditor')
    await execute('vscode.diff', inWorkspace('a.txt'), inWorkspace('b.txt'))
    await execute('workbench.action.closeAllEditors')
  },
  layout: async () => {
    await execute('workbench.action.toggleSidebarPosition')
    await execute('workbench.action.toggleSidebarPosition')
    await execute('workbench.action.output.toggleOutput')
    await execute('workbench.action.positionPanelRight')
    await execute('workbench.action.positionPanelBottom')
    await execute('workbench.action.alignPanelJustify')
    await execute('workbench.action.alignPanelCenter')
    await execute('workbench.action.closePanel')
    await execute('workbench.action.toggleStatusbarVisibility')
    await execute('workbench.action.toggleStatusbarVisibility')
    await execute('workbench.action.toggleCenteredLayout')
    await execute('workbench.action.toggleCenteredLayout')
  },
  settingsEditors: async () => {
    await execute('workbench.action.openSettings', 'editor.fontSize')
    await sleep(500)
    await execute('workbench.action.openGlobalKeybindings', 'copy')
    await sleep(500)
    await execute('search.action.openNewEditor', { query: 'first', triggerSearch: true })
    await sleep(500)
    await execute('workbench.action.closeAllEditors')
  },
  textFiles: async () => {
    const document = await vscode.workspace.openTextDocument(inWorkspace('a.txt'), { encoding: 'utf16le' })
    await vscode.window.showTextDocument(document)
    await sleep(100)
    await vscode.workspace.openTextDocument(inWorkspace('a.txt'), { encoding: 'utf8' })
    await sleep(100)
    const untitled = await vscode.workspace.openTextDocument({ content: 'const a = 1', language: 'javascript' })
    await vscode.window.showTextDocument(untitled)
    await vscode.languages.setTextDocumentLanguage(untitled, 'css')
    await sleep(100)
    await execute('workbench.action.revertAndCloseActiveEditor')
    await execute('workbench.action.closeAllEditors')
  },
  themes: async () => {
    await update('workbench.colorTheme', 'Default Light Modern')
    await update('workbench.iconTheme', 'vs-minimal')
    await update('workbench.colorCustomizations', { 'statusBar.background': '#ff0000' })
    await update('editor.tokenColorCustomizations', { comments: '#00ff00' })
    await update('editor.tokenColorCustomizations', undefined)
    await update('workbench.colorCustomizations', undefined)
    await update('workbench.iconTheme', undefined)
    await update('workbench.colorTheme', undefined)
  },
  views: async () => {
    await execute('vscode.moveViews', { destinationId: 'workbench.view.search', viewIds: ['outline'] })
    await execute('outline.focus')
    await execute('workbench.action.resetViewLocations')
    await execute('workbench.view.explorer')
  },
  zenMode: async () => {
    await show('a.txt')
    await execute('workbench.action.toggleZenMode')
    await sleep(300)
    await execute('workbench.action.toggleZenMode')
    await execute('workbench.action.closeAllEditors')
  },
}

exports.activate = (context) => {
  context.subscriptions.push(
    vscode.commands.registerCommand('services-use.run', async () => {
      const failed = []
      for (const [name, step] of Object.entries(steps)) {
        try {
          await Promise.race([
            step(),
            sleep(15_000).then(() => {
              throw new Error('timeout')
            }),
          ])
        } catch (error) {
          failed.push(`${name} after ${current}: ${error}`)
        }
      }
      if (failed.length > 0) {
        await vscode.workspace.fs.writeFile(inWorkspace('failed.txt'), new TextEncoder().encode(failed.join('\n')))
      }
      void vscode.window.showInformationMessage(failed.length > 0 ? 'Services Use: failed' : 'Services Use: complete')
    }),
  )
  void vscode.window.showInformationMessage('Services Use: ready')
}
