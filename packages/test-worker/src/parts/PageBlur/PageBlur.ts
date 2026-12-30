import { VError } from '@lvce-editor/verror'
import { DevtoolsProtocolRuntime } from '../DevtoolsProtocol/DevtoolsProtocol.ts'

// Like PageFocus, use the globally exposed electron module: the electron object id
// captured at startup can be gone by the time a test blurs the window.
const script = `(async function () {
  const electron = globalThis._____electron
  const { BrowserWindow } = electron
  const browserWindows = BrowserWindow.getAllWindows()
  const browserWindow = browserWindows[0]
  if(!browserWindow){
    throw new Error("no browser window found")
  }
  browserWindow.blur()
})()`

export const blur = async ({ electronRpc }: any) => {
  try {
    await DevtoolsProtocolRuntime.evaluate(electronRpc, {
      awaitPromise: true,
      expression: script,
    })
  } catch (error) {
    throw new VError(error, `Failed to blur page`)
  }
}
