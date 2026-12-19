import WebSocket from 'ws'
import * as Json from '../Json/Json.ts'
import { VError } from '../VError/VError.ts'
import * as WaitForWebsocketToBeOpen from '../WaitForWebSocketToBeOpen/WaitForWebSocketToBeOpen.ts'

export const createConnection = async (wsUrl: string, webSocketCompression: boolean) => {
  try {
    const webSocket = new WebSocket(wsUrl, { perMessageDeflate: webSocketCompression })
    await WaitForWebsocketToBeOpen.waitForWebSocketToBeOpen(webSocket)
    let messageListener: ((message: unknown) => void) | null = null
    return {
      dispose() {
        webSocket.close()
      },
      get onmessage() {
        return messageListener
      },
      set onmessage(listener: ((message: unknown) => void) | null) {
        messageListener = listener
        const handleMessage = (event: WebSocket.MessageEvent) => {
          const parsed = JSON.parse(String(event.data))
          listener?.(parsed)
        }
        webSocket.onmessage = handleMessage
      },
      send(message: unknown): void {
        webSocket.send(Json.stringify(message))
      },
    }
  } catch (error) {
    throw new VError(error, `Failed to create websocket connection`)
  }
}
