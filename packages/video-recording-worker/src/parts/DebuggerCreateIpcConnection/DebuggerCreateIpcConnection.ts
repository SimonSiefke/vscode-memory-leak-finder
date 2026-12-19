import WebSocket from 'ws'
import { createRpc } from '../DebuggerCreateRpcConnection/DebuggerCreateRpcConnection.ts'
import * as Json from '../Json/Json.ts'
import { VError } from '../VError/VError.ts'
import * as WaitForWebsocketToBeOpen from '../WaitForWebSocketToBeOpen/WaitForWebSocketToBeOpen.ts'

export const createConnection = async (wsUrl: string, webSocketCompression: boolean): Promise<any> => {
  try {
    const webSocket = new WebSocket(wsUrl, { perMessageDeflate: webSocketCompression })
    await WaitForWebsocketToBeOpen.waitForWebSocketToBeOpen(webSocket)
    const ipc = {
      get onmessage() {
        return webSocket.onmessage
      },
      set onmessage(listener) {
        const handleMessage = (event: any) => {
          const parsed = JSON.parse(event.data)
          // @ts-expect-error
          listener(parsed)
        }
        webSocket.onmessage = handleMessage
      },
      send(message: any) {
        webSocket.send(Json.stringify(message))
      },
    }
    const rpc = createRpc(ipc)
    return rpc
  } catch (error) {
    throw new VError(error, `Failed to create websocket connection`)
  }
}
