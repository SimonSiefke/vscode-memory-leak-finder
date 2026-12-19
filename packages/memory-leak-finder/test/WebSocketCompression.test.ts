import { expect, test } from '@jest/globals'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'
import { createConnection } from '../src/parts/DebuggerCreateIpcConnection/DebuggerCreateIpcConnection.ts'

const getRequestedExtensions = async (webSocketCompression: boolean): Promise<string | undefined> => {
  const server = new WebSocketServer({ host: '127.0.0.1', perMessageDeflate: true, port: 0 })
  await once(server, 'listening')
  const requested = new Promise<string | undefined>((resolve) => {
    server.once('connection', (_socket, request) => resolve(request.headers['sec-websocket-extensions']))
  })
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
  const connection: any = await createConnection(url, { webSocketCompression })
  try {
    return await requested
  } finally {
    connection.dispose?.()
    for (const client of server.clients) {
      client.terminate()
    }
    server.close()
  }
}

test('does not request permessage-deflate when websocket compression is disabled', async () => {
  expect(await getRequestedExtensions(false)).toBeUndefined()
})

test('requests permessage-deflate when websocket compression is enabled', async () => {
  expect(await getRequestedExtensions(true)).toContain('permessage-deflate')
})
