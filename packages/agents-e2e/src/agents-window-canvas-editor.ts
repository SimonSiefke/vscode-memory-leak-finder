import type { TestContext } from '../../e2e/types.ts'
import { connectToCanvasFixture, waitFor } from '../helpers/InboxCanvasFixture.ts'

const reply = 'Hello from the mocked Agents window.'

export const run = async ({ AgentsWindow, Electron, Workbench }: TestContext): Promise<void> => {
  await AgentsWindow.shouldBeVisible()
  const fixture = await connectToCanvasFixture({ Electron, Workbench })
  const stamp = Date.now()
  const owner = `Canvas editor owner ${stamp}`
  const peer = `Canvas editor peer ${stamp}`
  const created = new Set<string>()
  const errors: unknown[] = []
  const createChat = async (title: string) => {
    await AgentsWindow.newChat()
    await AgentsWindow.selectNoWorkspace()
    created.add(title)
    await AgentsWindow.sendNewChat(title)
    await AgentsWindow.shouldHaveReply(reply)
  }
  try {
    await createChat(owner)
    const { resource, url } = await fixture.openNewCanvas(owner)
    const urlPattern = new RegExp(`^http://127\\.0\\.0\\.1:${new URL(url).port}/?$`)
    await fixture.expectSubscribed(resource, true)
    await AgentsWindow.shouldHaveCanvasEditor(true)
    const { id } = await Electron.waitForWebContentsView({ urlPattern })
    await Electron.waitForWebContentsText({ webContentsId: id, urlPattern, selector: 'h1', text: 'Inbox contract canvas' })

    await createChat(peer)
    await AgentsWindow.shouldHaveCanvasEditor(false)
    await AgentsWindow.openChat(owner)
    await AgentsWindow.shouldHaveCanvasEditor(true)
    const restored = await Electron.waitForWebContentsView({ urlPattern })
    if (restored.id !== id) throw new Error(`Switching chats replaced canvas web contents ${id} with ${restored.id}`)

    await AgentsWindow.deleteChat(owner)
    created.delete(owner)
    await AgentsWindow.shouldHaveCanvasEditor(false)
    await waitFor(
      'canvas web contents to be released after deleting the owning chat',
      () => Electron.getWebContents(id),
      (entry) => entry === undefined,
    )
    await AgentsWindow.shouldHaveSession(peer)
  } catch (error) {
    errors.push(error)
  } finally {
    for (const title of created) {
      try {
        await AgentsWindow.deleteChat(title)
      } catch (error) {
        errors.push(error)
      }
    }
  }
  if (errors.length) throw new AggregateError(errors, errors.map((error) => String(error)).join('\n'))
}
