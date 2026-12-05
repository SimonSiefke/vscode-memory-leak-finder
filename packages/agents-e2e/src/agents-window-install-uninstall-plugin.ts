import { randomUUID } from 'node:crypto'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from '../../e2e/types.ts'

export const run = async ({ AgentsWindow, QuickPick }: TestContext): Promise<void> => {
  const fixture = await mkdtemp(join(tmpdir(), 'agents-e2e-plugin-'))
  try {
    const name = `agents-window-e2e-plugin-${randomUUID().slice(0, 8)}`
    const source = join(fixture, name)
    const manifestDir = join(source, '.plugin')
    await mkdir(manifestDir, { recursive: true })
    await writeFile(join(manifestDir, 'plugin.json'), JSON.stringify({ name, version: '1.0.0', description: 'Agents window E2E fixture' }))

    const title = `Plugin lifecycle ${name}`
    await AgentsWindow.shouldBeVisible()
    await AgentsWindow.newChat()
    await AgentsWindow.selectNoWorkspace()
    await AgentsWindow.sendNewChat(title)
    await AgentsWindow.shouldHaveReply('Hello from the mocked Agents window.')

    await QuickPick.executeCommand('Chat: Install Plugin from Source', { pressKeyOnce: true, stayVisible: 'dont-care' })
    await QuickPick.fill(source)
    await QuickPick.pressEnter()
    await QuickPick.shouldBeHidden()
    await AgentsWindow.shouldHaveInstalledPlugin(name, true)
    await AgentsWindow.uninstallPlugin(name)
    await access(join(manifestDir, 'plugin.json'))
    await AgentsWindow.closePluginManagement()
    await AgentsWindow.deleteChat(title)
  } finally {
    await rm(fixture, { recursive: true, force: true })
  }
}
