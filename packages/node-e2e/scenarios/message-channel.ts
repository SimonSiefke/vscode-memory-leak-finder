import { once } from 'node:events'
import { MessageChannel, receiveMessageOnPort } from 'node:worker_threads'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const { port1, port2 } = new MessageChannel()
  port1.postMessage({ value: 1 })
  receiveMessageOnPort(port2)
  const received = once(port2, 'message')
  const transferred = new MessageChannel()
  port1.postMessage(transferred.port1, [transferred.port1])
  const [port] = await received
  port.close()
  port1.close()
  await once(port2, 'close')
}
