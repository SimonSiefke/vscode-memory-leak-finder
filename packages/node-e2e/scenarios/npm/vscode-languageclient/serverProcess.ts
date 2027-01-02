// A minimal language server without dependencies. The last arguments select the transport, as the client passes them.
import { connect } from 'node:net'
import type { Readable, Writable } from 'node:stream'

type Send = (message: object) => void

const argument = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)

if (process.argv.includes('--exit-early')) process.exit(3)

const handle = ({ id, method }: any, send: Send) => {
  if (method === 'initialize') send({ jsonrpc: '2.0', id, result: { capabilities: {} } })
  if (method === 'shutdown') send({ jsonrpc: '2.0', id, result: null })
  if (method === 'exit') process.exit(0)
}

const listen = (input: Readable, output: Writable) => {
  const send: Send = (message) => {
    const body = JSON.stringify(message)
    output.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
  }
  let data: Buffer = Buffer.alloc(0)
  input.on('data', (chunk: Buffer) => {
    data = Buffer.concat([data, chunk])
    while (true) {
      const end = data.indexOf('\r\n\r\n')
      if (end === -1) return
      const length = Number(/Content-Length: (\d+)/i.exec(data.toString('utf8', 0, end))?.[1])
      if (data.length < end + 4 + length) return
      handle(JSON.parse(data.toString('utf8', end + 4, end + 4 + length)), send)
      data = data.subarray(end + 4 + length)
    }
  })
}

const pipe = argument('pipe')
const port = argument('socket')
if (process.argv.includes('--node-ipc')) {
  process.on('message', (message) => handle(message, (answer) => process.send!(answer)))
  process.on('disconnect', () => process.exit(0))
} else if (pipe || port) {
  const socket = pipe ? connect(pipe) : connect(Number(port), '127.0.0.1')
  socket.on('close', () => process.exit(0))
  listen(socket, socket)
} else {
  listen(process.stdin, process.stdout)
}
