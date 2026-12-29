import type { TestContext } from '../types.ts'

export const skip = 1

export const setup = async ({ Comments, Editor, Extensions, Workspace }: TestContext): Promise<void> => {
  await Extensions.add({
    expectedName: 'Comment Range',
    path: 'packages/e2e/fixtures/sample.comment-range',
  })
  await Workspace.setFiles([
    {
      content: 'first line\nsecond line\nthird line\n',
      name: 'comments.txt',
    },
  ])
  await Editor.closeAll()
  await Editor.open('comments.txt')
  await Comments.shouldBeVisible()
}

export const run = async ({ Comments }: TestContext): Promise<void> => {
  await Comments.collapseAll()
  await Comments.expandAll()
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
