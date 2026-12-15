import { expect, test } from '@jest/globals'
import { once } from 'node:events'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { MessageChannel } from 'node:worker_threads'
import { PortStream } from '../src/parts/PortStream/PortStream.ts'

test('ending the source output forwards all chunks and then closes the port', async () => {
  const { port1, port2 } = new MessageChannel()
  const received: string[] = []
  const decoder = new TextDecoder()
  port1.on('message', (message) => received.push(decoder.decode(message)))
  const closed = once(port1, 'close')
  await pipeline(Readable.from([Buffer.from('Debugger listening on ws://x\n'), Buffer.from('exit\n')]), new PortStream(port2))
  await closed
  expect(received).toEqual(['Debugger listening on ws://x\n', 'exit\n'])
})

test('destroying the port stream closes the port', async () => {
  const { port1, port2 } = new MessageChannel()
  port1.start()
  const closed = once(port1, 'close')
  new PortStream(port2).destroy()
  await closed
})
