import { BroadcastChannel } from 'node:worker_threads'

export const runtimes = ['node', 'bun']

export const run = async () => {
  const sender = new BroadcastChannel('node-e2e')
  const receiver = new BroadcastChannel('node-e2e')
  const received = new Promise((resolve) => (receiver.onmessage = resolve))
  sender.postMessage('hello')
  await received
  sender.close()
  receiver.close()
}
