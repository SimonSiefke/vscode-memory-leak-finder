import type { TestContext } from '../types.ts'

export const skip = 1

const tabCount = 3

const getNotebook = (source: string): string => {
  const cells = [{ cell_type: 'code', metadata: {}, source: [source] }]
  return JSON.stringify({ cells, metadata: { language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 2 }, null, 2) + '\n'
}

const originalFiles = [
  { content: 'alpha\n', name: 'alpha.txt' },
  { content: 'beta\n', name: 'beta.txt' },
  { content: getNotebook('a'), name: 'notebook-1.ipynb' },
  { content: getNotebook('aa'), name: 'notebook-2.ipynb' },
]

export const setup = async (context: TestContext): Promise<void> => {
  const { DiffEditor, Editor, Explorer, Extensions, MultiDiffEditor, SideBar, SourceControl, Workspace } = context
  await Extensions.addIfMissing({
    expectedName: 'scm-multi-diff-opener-sample',
    path: 'packages/e2e/fixtures/sample.scm-multi-diff-opener',
  })
  await Editor.closeAll()
  await Workspace.setFilesWithoutWaiting(originalFiles)
  await Workspace.initializeGitRepository()
  await Workspace.gitAdd()
  await Workspace.gitCommit('initial files')
  await Workspace.add({ content: 'alpha changed\n', name: 'alpha.txt' })
  await Workspace.add({ content: 'beta changed\n', name: 'beta.txt' })
  await SourceControl.show()
  await SourceControl.shouldHaveUnstagedFile('alpha.txt')
  await SourceControl.shouldHaveUnstagedFile('beta.txt')
  await Editor.open('alpha.txt')
  await MultiDiffEditor.openSourceControlChanges()
  await MultiDiffEditor.shouldBeVisible()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('notebook-1.ipynb')
  await DiffEditor.open({
    cell1Content: 'a',
    cell2Content: 'aa',
    file1: 'notebook-1.ipynb',
    file1Content: '',
    file2: 'notebook-2.ipynb',
    file2Content: '',
  })
  await SideBar.hide()
  await Editor.switchToTab('alpha.txt')
}

export const run = async ({ Editor, QuickPick }: TestContext): Promise<void> => {
  // once around through all tabs
  for (let i = 0; i < tabCount; i++) {
    await QuickPick.executeCommand('View: Open Next Editor')
  }
  await Editor.shouldHaveActiveTab('alpha.txt')
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
}
