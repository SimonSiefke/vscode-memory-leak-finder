import type { TestContext } from '../types.ts'

export const skip = 1

const statusBarItemId = 'memory-leak-fixtures.editor-close-while-loading.editorFixture'

const getNotebook = (source: string): string => {
  const cells = Array.from({ length: 30 }, () => ({ cell_type: 'code', metadata: {}, source: [source] }))
  return JSON.stringify({ cells, metadata: { language_info: { name: 'python' } }, nbformat: 4, nbformat_minor: 2 }, null, 2) + '\n'
}

const getLargeFile = (value: number): string => {
  return Array.from({ length: 5000 }, (_, i) => `export const value${i} = ${i % 7 === 0 ? value : i}\n`).join('')
}

let closed = 0

export const setup = async ({ Editor, Extensions, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  closed = 0
  await Editor.closeAll()
  await Workspace.setFiles([
    { content: 'a', name: 'a.txt' },
    { content: getNotebook('a'), name: 'notebook-1.ipynb' },
    { content: getNotebook('aa'), name: 'notebook-2.ipynb' },
    { content: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>\n', name: 'image.svg' },
    { content: getLargeFile(1), name: 'large.ts' },
    { content: getLargeFile(2), name: 'large-2.ts' },
    { content: '# Title\n', name: 'readme.md' },
  ])
  await Extensions.addIfMissing({
    expectedName: 'Editor Close While Loading',
    path: 'packages/e2e/fixtures/sample.editor-close-while-loading',
  })
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('a.txt')
  await StatusBar.item(statusBarItemId).shouldHaveText('Editors closed: 0', { timeout: 60_000 })
}

export const run = async ({ Editor, QuickPick, StatusBar }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Editor Fixture: Open And Close')
  closed++
  await StatusBar.item(statusBarItemId).shouldHaveText(`Editors closed: ${closed}`, { timeout: 60_000 })
  await Editor.shouldHaveActiveTab('a.txt')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
