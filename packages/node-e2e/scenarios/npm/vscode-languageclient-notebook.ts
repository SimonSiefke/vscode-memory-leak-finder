import type { Scenario } from '../../src/types.ts'
import { create, editor, load as loadClient, packages, settle, shortenDelay, vscode } from './vscode-languageclient/setup.ts'

export { packages }

export const load = async (importPackage: (name: string) => Promise<any>) => {
  // The background scheduler waits 500 ms between two documents.
  shortenDelay(500, 1)
  await loadClient(importPackage)
}

let notebook: any
let id = 0

class CellDocument {
  uri: any
  languageId = 'python'
  version = 1
  isClosed = false
  constructor(uri: any) {
    this.uri = uri
  }
  getText() {
    return 'print(1)'
  }
}

const createCell = (notebook: any) => ({
  notebook,
  kind: 2,
  metadata: {},
  executionSummary: undefined,
  document: new CellDocument(vscode.Uri.parse(`vscode-notebook-cell:${notebook.uri.path}#${id++}`)),
})

const openNotebook = () => {
  const cells: any[] = []
  const notebook = {
    uri: vscode.Uri.file(`/workspace/${id++}.ipynb`),
    notebookType: 'jupyter-notebook',
    version: 1,
    metadata: {},
    cells,
    getCells: () => [...cells],
  }
  cells.push(createCell(notebook), createCell(notebook))
  const tab = { input: Object.assign(new vscode.TabInputNotebook(), { uri: notebook.uri }) }
  vscode.window.tabGroups.all[0].tabs.push(tab)
  editor.windowEvents.changeTabs.fire({ opened: [tab], closed: [], changed: [] })
  vscode.workspace.notebookDocuments = [...vscode.workspace.notebookDocuments, notebook]
  editor.events.onDidOpenNotebookDocument.fire(notebook)
  return notebook
}

const closeNotebook = (notebook: any) => {
  const { tabs } = vscode.window.tabGroups.all[0]
  const closed = tabs.splice(
    tabs.findIndex(({ input }: any) => input.uri === notebook.uri),
    1,
  )
  editor.windowEvents.changeTabs.fire({ opened: [], closed, changed: [] })
  vscode.workspace.notebookDocuments = vscode.workspace.notebookDocuments.filter((other: any) => other !== notebook)
  editor.events.onDidCloseNotebookDocument.fire(notebook)
}

const changeCells = (notebook: any, addedCells: any[], removedCells: any[]) => {
  for (const cell of removedCells) notebook.cells.splice(notebook.cells.indexOf(cell), 1)
  notebook.cells.push(...addedCells)
  notebook.version++
  editor.events.onDidChangeNotebookDocument.fire({
    notebook,
    metadata: undefined,
    cellChanges: [],
    contentChanges: [{ addedCells, removedCells }],
  })
  for (const { document } of removedCells) {
    document.isClosed = true
    editor.events.onDidCloseTextDocument.fire(document)
  }
}

const setup = async () => {
  if (notebook) return
  const { client } = create(
    {
      capabilities: {
        notebookDocumentSync: { notebookSelector: [{ notebook: '*', cells: [{ language: 'python' }] }] },
        diagnosticProvider: { interFileDependencies: true, workspaceDiagnostics: false },
      },
      onConnection: (connection) => connection.onRequest('textDocument/diagnostic', () => ({ kind: 'full', items: [] })),
    },
    { documentSelector: [{ language: 'python' }] },
  )
  await client.start()
  notebook = openNotebook()
  await settle()
}

export const scenarios: Record<string, Scenario> = {
  'open-close': {
    setup,
    async run() {
      const other = openNotebook()
      await settle()
      closeNotebook(other)
      await settle()
    },
  },
  // Add a cell, edit it, go back to the first cell and delete the new one.
  'add-and-delete-cell': {
    setup,
    async run() {
      const [first] = notebook.cells
      const cell = createCell(notebook)
      changeCells(notebook, [cell], [])
      await settle()
      editor.setActiveDocument(cell.document)
      await settle()
      editor.setActiveDocument(first.document)
      await settle()
      changeCells(notebook, [], [cell])
      await settle()
    },
  },
}
