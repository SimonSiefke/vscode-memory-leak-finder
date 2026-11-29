import { setTimeout as delay } from 'node:timers/promises'
import type { TestContext } from '../types.ts'

export const skip = 1
export const requiresNetwork = true

const waitForRemoteWorkspace = async (Workbench: TestContext['Workbench'], folderPath?: string): Promise<void> => {
  const deadline = performance.now() + 60_000
  while (performance.now() < deadline) {
    const ready = await Workbench.evaluate({
      expression: `(() => {
        const configuration = globalThis.vscode?.context.configuration()
        const connected = configuration?.remoteAuthority?.startsWith('ssh-remote+') &&
          document.getElementById('status.host')?.querySelector('.codicon-remote')
        const expectedPath = ${JSON.stringify(folderPath ?? null)}
        return Boolean(connected && (!expectedPath || configuration.workspace?.uri?.path === expectedPath))
      })()`,
    })
    if (ready === true) {
      return
    }
    await delay(250)
  }
  throw new Error(`Timed out waiting for the SSH workbench${folderPath ? ` to open ${folderPath}` : ''}`)
}

export const setup = async ({
  Electron,
  Extensions,
  Panel,
  QuickPick,
  SideBar,
  SshServer,
  Workbench,
  Workspace,
}: TestContext): Promise<void> => {
  const folderPath = Workspace.getWorkspacePath()
  await Electron.mockDialog({ response: 1 })
  try {
    await Extensions.install({
      id: 'ms-vscode-remote.remote-ssh',
      name: 'Remote - SSH',
    })
    const connection = await SshServer.launch()
    await Workbench.connectToSsh(connection)
    await waitForRemoteWorkspace(Workbench)
    await QuickPick.executeCommand('File: Open Folder...', { pressKeyOnce: true, stayVisible: true })
    await QuickPick.fill(`${folderPath}/`)
    // Let the remote picker resolve the folder before accepting the path.
    await delay(800)
    await QuickPick.pressEnter()
    await waitForRemoteWorkspace(Workbench, folderPath)
    await Workbench.refreshAfterNavigation()
    await SideBar.hide()
    await Panel.hide()
  } catch (error) {
    await teardown({ Electron, SshServer })
    throw error
  }
}

export const run = async ({ Workbench, Workspace }: TestContext): Promise<void> => {
  await Workbench.reload()
  await waitForRemoteWorkspace(Workbench, Workspace.getWorkspacePath())
}

export const teardown = async ({ Electron, SshServer }: Pick<TestContext, 'Electron' | 'SshServer'>): Promise<void> => {
  try {
    await Electron.unmockElectron('dialog', 'showMessageBox')
  } finally {
    await SshServer.dispose()
  }
}
