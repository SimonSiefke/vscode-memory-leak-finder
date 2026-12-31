import type { TestContext } from '../types.ts'

export const skip = 1

const sections = Array.from({ length: 50 }, (_, i) => `// MARK: section ${i}\nconst value${i} = ${i}\n`).join('\n')

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    { content: sections, name: 'test.ts' },
    { content: JSON.stringify({ 'editor.minimap.enabled': true }, null, 2) + '\n', name: '.vscode/settings.json' },
  ])
  await Editor.closeAll()
  await SideBar.hide()
  await Editor.open('test.ts')
  await Editor.shouldHaveMinimap()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  // each language change computes the section headers of the minimap again
  await Editor.setLanguageMode('JavaScript')
  await new Promise((resolve) => setTimeout(resolve, 1500))
  await Editor.setLanguageMode('TypeScript')
  await new Promise((resolve) => setTimeout(resolve, 1500))
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
