import type { TestContext } from '../types.js'

export const skip = 1

const testId = 'integrated-browser-open-and-close'
const url = 'http://localhost:3001/'
const urlPattern = /^http:\/\/localhost:3001\//

export const setup = async ({ Editor, SimpleBrowser, Workspace }: TestContext): Promise<void> => {
  await Workspace.setFiles([])
  await Editor.closeAll()
  await SimpleBrowser.createMockServer({
    id: testId,
    port: 3001,
  })
}

export const run = async ({ Editor, Electron, QuickPick }: TestContext): Promise<void> => {
  await QuickPick.executeCommand('Browser: Open Integrated Browser', {
    pressKeyOnce: true,
    stayVisible: 'dont-care',
  })
  await QuickPick.type(url)
  await QuickPick.pressEnter()
  const view = await Electron.waitForWebContentsView({ urlPattern })
  await Editor.closeAll()
  for (let i = 0; i < 100; i++) {
    if (!(await Electron.getWebContents(view.id))) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Expected the browser view to be destroyed')
}

export const teardown = async ({ Editor, SimpleBrowser }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await SimpleBrowser.disposeMockServer({
    id: testId,
  })
}
