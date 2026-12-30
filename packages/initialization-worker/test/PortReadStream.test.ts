import { expect, test } from '@jest/globals'
import { MessageChannel } from 'node:worker_threads'
import { PortReadStream } from '../src/parts/PortReadStream/PortReadStream.ts'
import { waitForDebuggerListening } from '../src/parts/WaitForDebuggerListening/WaitForDebuggerListening.ts'
import { waitForDevtoolsListening } from '../src/parts/WaitForDevtoolsListening/WaitForDevtoolsListening.ts'

const encoder = new TextEncoder()

test('closing the port after the IDE exits fails the DevTools wait immediately with recent output', async () => {
  const { port1, port2 } = new MessageChannel()
  const stream = new PortReadStream(port1)
  port2.postMessage(encoder.encode('Debugger listening on ws://127.0.0.1:1234/abc\n'))
  expect(await waitForDebuggerListening(stream)).toBe('ws://127.0.0.1:1234/abc')
  port2.postMessage(encoder.encode('Debugger attached.\n'))
  port2.close()
  const start = Date.now()
  await expect(waitForDevtoolsListening(stream)).rejects.toThrow(
    'Output closed while waiting for DevTools listening on. Recent output:\nDebugger attached.',
  )
  expect(Date.now() - start).toBeLessThan(10_000)
})

test('output queued before the port closes is still delivered', async () => {
  const { port1, port2 } = new MessageChannel()
  const stream = new PortReadStream(port1)
  port2.postMessage(encoder.encode('Debugger listening on ws://127.0.0.1:1234/abc\n'))
  port2.postMessage(encoder.encode('DevTools listening on ws://127.0.0.1:9222/devtools/browser/abc\n'))
  port2.close()
  expect(await waitForDebuggerListening(stream)).toBe('ws://127.0.0.1:1234/abc')
  expect(await waitForDevtoolsListening(stream)).toBe('ws://127.0.0.1:9222/devtools/browser/abc')
})
