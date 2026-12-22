import { waitForClose } from '../../src/helpers.ts'

export const packages = { ws: '8.23.4' }
let WebSocket: any
let WebSocketServer: any
let server: any
export const load = async (importPackage: (name: string) => Promise<any>) => {
  ;({ WebSocket, WebSocketServer } = await importPackage('ws'))
  server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((resolve) => server.once('listening', resolve))
}
export const scenarios = {
  'client-close': {
    run: async () => {
      const client = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
      client.once('open', () => client.close())
      await waitForClose(client)
    },
  },
}
