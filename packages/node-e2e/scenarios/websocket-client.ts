import { once } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { createHash } from 'node:crypto'

export const runtimes = ['node', 'bun']

// Minimal WebSocket server: accepts the handshake, greets, and answers the close frame.
const server = http.createServer()
server.on('upgrade', (request, socket) => {
  const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.on('error', () => {})
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  socket.write(Buffer.from([0x81, 2, 0x68, 0x69]))
  socket.on('data', () => socket.end(Buffer.from([0x88, 2, 0x03, 0xe8])))
})
let url = ''

export const setup = async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export const run = async () => {
  const socket = new WebSocket(url)
  await new Promise((resolve) => socket.addEventListener('message', resolve, { once: true }))
  const closed = new Promise((resolve) => socket.addEventListener('close', resolve, { once: true }))
  socket.close(1000)
  await closed
}

export const teardown = () => {
  server.closeAllConnections()
  server.close()
}
