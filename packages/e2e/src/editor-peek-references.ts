import type { TestContext } from '../types.ts'

export const skip = 1

const content = `function add(a: number, b: string): void {}

function run(): void {
  add(1, 'a')
}

run()
const invalid: string = 1
`

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content,
      name: 'file.ts',
    },
  ])
  await Editor.closeAll()
  await Editor.open('file.ts')
  await Editor.shouldHaveSquigglyError()
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.setCursor(1, 11)
  await Editor.peekReferences({ itemCount: 2 })
  await Editor.closePeekDefinition()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
