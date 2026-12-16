import type { TestContext } from '../types.ts'

const expectedHtml =
  '<!DOCTYPE html>\n<html lang="en">\n<head>\n    <meta charset="UTF-8">\n    <meta name="viewport" content="width=device-width, initial-scale=1.0">\n    <title>Document</title>\n</head>\n<body><h1>hello world</h1>\n        </body>\n</html>'

export const skip = 1

export const setup = async ({ Editor, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([
    {
      content: '',
      name: 'test.html',
    },
  ])
  await Editor.closeAll()
  await Editor.open('test.html')
  await Editor.shouldHaveBreadCrumb('test.html')
}

export const run = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.type('!')
  await Editor.press('Enter')
  // Press Tab to navigate to the initial-scale "1.0" placeholder
  await Editor.press('Tab')
  await Editor.shouldHaveCursorPosition('Ln 5, Col 73 (3 selected)')
  // Press Tab to navigate to title "Document" placeholder
  await Editor.press('Tab')
  await Editor.shouldHaveCursorPosition('Ln 6, Col 20 (8 selected)')
  // Press Tab to navigate to body placeholder
  await Editor.press('Tab')
  await Editor.shouldHaveCursorPosition('Ln 9, Col 5')
  // Press Tab one more time to exit snippet mode
  await Editor.press('Tab')
  await Editor.shouldHaveCursorPosition('Ln 9, Col 9')
  await Editor.type('<h1>hello world</h1>')
  await Editor.shouldHaveText(expectedHtml)
  await Editor.selectAll()
  await Editor.deleteAll()
  await Editor.shouldHaveText('')
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.save({ viaKeyBoard: true })
  await Editor.closeAll()
}
