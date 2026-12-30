import type { TestContext } from '../types.ts'

export const skip = 1

const fileCount = 30

let index = 0

export const setup = async ({ Editor, SideBar, Workspace }: TestContext): Promise<void> => {
  index = 0
  await Workspace.setFiles([
    { content: '{}\n', name: 'tsconfig.json' },
    ...Array.from({ length: fileCount }, (_, i) => [
      { content: `export const value${i}: string = ${i}\n`, name: `script-${i}.ts` },
      { content: `# heading ${i}\n\n[link](./page-${i}.md)\n`, name: `page-${i}.md` },
      { content: `{ "value": ${i} \n`, name: `data-${i}.json` },
      { content: `.a${i} { color: red; colr: blue }\n`, name: `style-${i}.css` },
      { content: `<style>.a${i} { color: red }</style>\n<p>text</p>\n`, name: `index-${i}.html` },
    ]).flat(),
  ])
  await Editor.closeAll()
  await SideBar.hide()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  // new files each time, so that everything that is kept for a file is visible
  const i = index++
  await Editor.open(`script-${i}.ts`)
  await Editor.shouldHaveSquigglyError()
  await Editor.open(`data-${i}.json`)
  await Editor.shouldHaveSquigglyError()
  await Editor.open(`page-${i}.md`)
  await Editor.open(`style-${i}.css`)
  await Editor.open(`index-${i}.html`)
  await Editor.closeAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
