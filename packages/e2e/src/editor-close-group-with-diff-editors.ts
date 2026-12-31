import type { TestContext } from '../types.ts'

export const skip = 1

const getNotebook = (source: string): string => {
  const cells = [{ cell_type: 'code', metadata: {}, source: [source] }]
  return JSON.stringify({ cells, metadata: { language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 2 }, null, 2) + '\n'
}

const originalFiles = [
  { content: 'alpha\n', name: 'alpha.txt' },
  { content: 'beta\n', name: 'beta.txt' },
  { content: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>\n', name: 'image.svg' },
  { content: getNotebook('a'), name: 'notebook-1.ipynb' },
  { content: getNotebook('aa'), name: 'notebook-2.ipynb' },
]

export const setup = async (context: TestContext): Promise<void> => {
  const { Editor, Extensions, SideBar, SourceControl, Workspace } = context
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
  await SideBar.hide()
  await Editor.open('alpha.txt')
}

export const run = async ({ DiffEditor, Editor, MultiDiffEditor, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('View: Split Editor Right')
  await Editor.open('image.svg')
  await Editor.open('notebook-1.ipynb')
  await MultiDiffEditor.openSourceControlChanges()
  await MultiDiffEditor.shouldBeVisible()
  await DiffEditor.open({
    cell1Content: 'a',
    cell2Content: 'aa',
    file1: 'notebook-1.ipynb',
    file1Content: '',
    file2: 'notebook-2.ipynb',
    file2Content: '',
  })
  // the text editor takes the keyboard focus, so that the quick pick can be opened
  await Editor.open('beta.txt')
  // closes the group too, so that its editor panes are disposed
  await QuickPick.executeCommand('View: Close All Editors in Group')
  await Editor.shouldHaveActiveTab('alpha.txt')
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
}
