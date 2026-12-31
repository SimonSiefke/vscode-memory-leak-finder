import type { Dynamic } from '../Types/Types.ts'
import { connectToDevtoolsWithJsonUrl } from '../ConnectToDevtoolsWithJsonUrl/ConnectToDevtoolsWithJsonUrl.ts'
import * as DebuggerCreateIpcConnection from '../DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts'
import { DevtoolsProtocolTarget } from '../DevtoolsProtocol/DevtoolsProtocol.ts'
import * as GetIntegratedBrowserMeasureRpc from '../GetIntegratedBrowserMeasureRpc/GetIntegratedBrowserMeasureRpc.ts'
import { waitForSession } from '../WaitForSession/WaitForSession.ts'
export const getMeasureRpc = async (
  devtoolsWebSocketUrl: string,
  electronWebSocketUrl: string,
  attachedToPageTimeout: number,
  measureNode: boolean,
  inspectSharedProcess: boolean,
  inspectExtensions: boolean,
  inspectIntegratedBrowser: boolean,
  inspectPtyHost: boolean,
  inspectPtyHostPort: number,
  inspectSharedProcessPort: number,
  inspectExtensionsPort: number,
  excludedTargetIds: readonly string[],
  inspectExternalRuntime = false,
  externalRuntimeInspectPort = 0,
  externalRuntimeName = '',
  webSocketCompression = false,
): Promise<Dynamic> => {
  if (inspectExternalRuntime) {
    return connectToDevtoolsWithJsonUrl(externalRuntimeInspectPort, webSocketCompression, externalRuntimeName === 'bun' ? 'bun' : 'node')
  }
  const browserRpc = await DebuggerCreateIpcConnection.createConnection(devtoolsWebSocketUrl, { webSocketCompression })
  if (inspectIntegratedBrowser) {
    return GetIntegratedBrowserMeasureRpc.getIntegratedBrowserMeasureRpc(browserRpc, excludedTargetIds)
  }
  const { sessionRpc } = await waitForSession(browserRpc, attachedToPageTimeout)
  if (inspectSharedProcess) {
    await sessionRpc.dispose()
    const sharedProcessRpc = await connectToDevtoolsWithJsonUrl(inspectSharedProcessPort, webSocketCompression)
    return sharedProcessRpc
  }
  if (inspectExtensions) {
    await sessionRpc.dispose()
    const extensionsRpc = await connectToDevtoolsWithJsonUrl(inspectExtensionsPort, webSocketCompression)
    return extensionsRpc
  }
  if (inspectPtyHost) {
    await sessionRpc.dispose()
    const ptyhostRpc = await connectToDevtoolsWithJsonUrl(inspectPtyHostPort, webSocketCompression)
    return ptyhostRpc
  }
  if (measureNode) {
    await sessionRpc.dispose()
    const electronRpc = await DebuggerCreateIpcConnection.createConnection(electronWebSocketUrl, { webSocketCompression })
    return electronRpc
  }
  // Without target discovery, Chrome does not report crashed targets and the
  // pending command of a crashed target never settles.
  await DevtoolsProtocolTarget.setDiscoverTargets(browserRpc, { discover: true })
  await DevtoolsProtocolTarget.setAutoAttach(sessionRpc, {
    autoAttach: true,
    flatten: true,
    waitForDebuggerOnStart: false,
  })
  return sessionRpc
}
