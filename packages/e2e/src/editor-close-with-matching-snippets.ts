import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Editor, Explorer, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: JSON.stringify(
        {
          'Log Error': { body: 'console.error($1)', prefix: 'log' },
          'Log Message': { body: 'console.log($1)', prefix: 'log' },
        },
        null,
        2,
      ),
      name: '.vscode/sample.code-snippets',
    },
    { content: 'log', name: 'file.txt' },
  ])
  await Workspace.updateWorkspaceSettings({ 'editor.tabCompletion': 'onlySnippets' })
  await Editor.closeAll()
  await Explorer.focus()
  await Explorer.refresh()
  await Explorer.shouldHaveItem('file.txt')
  await SideBar.hide()
  await Editor.open('file.txt')
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.splitRight({ groupCount: 2 })
  // the text before the cursor is the prefix of two snippets
  await Editor.press('Home')
  await Editor.press('End')
  await Editor.shouldHaveEditorGroupCount(2)
  await Editor.closeActiveEditorGroup()
  await Editor.shouldHaveEditorGroupCount(1)
}

export const teardown = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([])
}
