import dgram from 'node:dgram'
import { once } from 'node:events'

export const runtimes = ['node', 'bun']

const { signal } = new AbortController()

export const run = async () => {
  const receiver = dgram.createSocket({ type: 'udp4', signal })
  receiver.bind(0, '127.0.0.1')
  await once(receiver, 'listening')
  const sender = dgram.createSocket('udp4')
  const message = once(receiver, 'message')
  sender.send('hello', receiver.address().port, '127.0.0.1')
  await message
  sender.close()
  receiver.close()
  await once(receiver, 'close')
}
